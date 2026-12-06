import game from './client.mjs'
import { locations } from './rtc.js'
import { receive } from './stream.js'
import { createDisplay } from './display.js'

const byId = do(id) document.getElementById(id)
const display = createDisplay(byId('sky'),byId('fallback'))
const link = byId('link')
const scanButton = byId('scan')
const keys = new Set()
let client = game.start()
let stream = {tail: null}
let socket
let rtc = null
let onlineRTC = false
let retry
let seq = 0
let angle = 0
let lastScan = -10000
let axisX = 0
let axisY = 0
let drag = null
let lastX = 0
let lastY = 0
let cachedBook = null
let contacts = game.contacts(client)

def bytes(xs)
	const out = []
	while xs.tail
		out.push(xs.head)
		xs = xs.tail
	return Uint8Array.from(out)

def send(xs)
	if socket and socket.readyState == WebSocket.OPEN
		socket.send(bytes(xs))

def steer(x,y)
	const buf = bytes(game.move(++seq,x,y))
	if rtc and rtc.send(buf)
		return
	if socket and socket.readyState == WebSocket.OPEN
		socket.send(buf)

def movement
	const x = drag != null ? axisX : Number(keys.has('d') or keys.has('arrowright')) - Number(keys.has('a') or keys.has('arrowleft'))
	const y = drag != null ? axisY : Number(keys.has('s') or keys.has('arrowdown')) - Number(keys.has('w') or keys.has('arrowup'))
	if x != lastX or y != lastY
		lastX = x
		lastY = y
		if x or y
			angle = Math.atan2(x,-y)
		steer(x,y)

def scan
	const t = performance.now()
	if client.model.ship.id and t - lastScan >= 1000
		lastScan = t
		send(game.scan(++seq))

def textAt(id, value)
	const el = byId(id)
	const str = String(value)
	if el.textContent != str
		el.textContent = str

def update
	const me = client.model.ship
	const sig = client.model.signal
	if client.model.book !== cachedBook
		contacts = game.contacts(client)
		cachedBook = client.model.book
	display.update(me,contacts)
	textAt('wallet',client.model.ticket.chips.toLocaleString())
	textAt('receipt',game.receipt(client.model.ticket))
	for id in ['pick0','pick1']
		byId(id).disabled = !me.id
	textAt('range',game.range(client) + ' u')
	textAt('relays',game.restored(sig.charge))
	textAt('charge',game.charge(sig.charge) + ' / 24')
	byId('meter').value = game.charge(sig.charge)
	textAt('salvage',(BigInt(sig.high) * BigInt(4294967296) + BigInt(sig.low)).toLocaleString())
	textAt('echo',game.artifact(sig.tier))
	textAt('fix',Math.round(me.x) + ' / ' + Math.round(me.y))
	textAt('until',Math.ceil((1200 - me.tick % 1200) / 20) + ' s')
	textAt('order',me.inside ? 'Spin here to ring the house bell' : 'Follow the gold arrow to join the pot')
	byId('arrow').style.transform = 'rotate(' + Math.atan2(sig.bx - me.x,me.y - sig.by) + 'rad)'
	if me.id
		link.textContent = onlineRTC ? 'Live · WebRTC floor' : 'Live · Casino floor'
		link.dataset.online = 'yes'

def onBytes(data)
	client = receive(stream,client,data)
	update()

def connect
	clearTimeout(retry)
	stream.tail = null
	client = game.start()
	keys.clear()
	drag = null
	lastX = lastY = 0
	seq = 0
	lastScan = -10000
	link.textContent = 'Connecting'
	link.dataset.online = 'no'
	socket = new WebSocket((location.protocol == 'https:' ? 'wss://' : 'ws://') + location.host + '/ws')
	socket.binaryType = 'arraybuffer'
	socket.onopen = do send(game.hello(''))
	socket.onmessage = do(e)
		if typeof e.data == 'string'
			const options = JSON.parse(e.data)
			if options.location and !rtc
				rtc = locations(options,do(buf)
					if buf.byteLength >= 7
						const tick = new DataView(buf.buffer,buf.byteOffset,buf.byteLength).getUint32(3,true)
						if ((tick - client.model.ship.tick) >>> 0) < 2147483648
							client = game.feed(client,buf,buf.byteLength)
							update()
				,do(enabled)
					onlineRTC = enabled
					if socket.readyState == WebSocket.OPEN
						steer(lastX,lastY)
					update()
				)
		else
			onBytes(new Uint8Array(e.data))
	socket.onclose = do
		const previous = rtc
		rtc = null
		onlineRTC = false
		if previous
			previous.close()
		client = game.start()
		update()
		link.textContent = 'Reconnecting'
		link.dataset.online = 'no'
		retry = setTimeout(connect,1500)

const table = byId('table')
def chooseTable
	const dice = table.value == '1'
	textAt('pick0',dice ? 'Low · 1–3' : 'Black')
	textAt('pick1',dice ? 'High · 4–6' : 'Red')
	textAt('odds',dice ? 'Roll one die. Pick the right half and collect twice your stake.' : 'Red or black pays 2× including your stake. Zero goes to the house.')
table.addEventListener('change',chooseTable)
def wager(pick)
	const field = byId('stake')
	if field.reportValidity() and client.model.ship.id
		send(game.bet(++seq,Number(table.value),pick,Number(field.value)))
byId('pick0').addEventListener('click',do wager(0))
byId('pick1').addEventListener('click',do wager(1))

const directions = new Set(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright'])
window.addEventListener('keydown',do(e)
	if ['INPUT','SELECT'].includes(e.target.tagName)
		return
	const k = e.key.toLowerCase()
	if directions.has(k)
		e.preventDefault()
		keys.add(k)
		movement()
	elif k == ' ' and e.target.tagName != 'BUTTON'
		e.preventDefault()
		unless e.repeat
			scan()
)
window.addEventListener('keyup',do(e)
	if keys.delete(e.key.toLowerCase())
		movement()
)
window.addEventListener('blur',do
	keys.clear()
	drag = null
	movement()
)
const field = byId('field')
def aim(e)
	const rect = field.getBoundingClientRect()
	const x = e.clientX - rect.left - rect.width / 2
	const y = e.clientY - rect.top - rect.height / 2
	const r = Math.hypot(x,y)
	axisX = r > 8 ? Math.round(100 * x/r) / 100 : 0
	axisY = r > 8 ? Math.round(100 * y/r) / 100 : 0
	movement()
field.addEventListener('pointerdown',do(e)
	drag = e.pointerId
	field.setPointerCapture(e.pointerId)
	aim(e)
)
field.addEventListener('pointermove',do(e)
	if drag == e.pointerId
		aim(e)
)
field.addEventListener('lostpointercapture',do
	drag = null
	movement()
)
scanButton.addEventListener('click',scan)

def paint(now)
	const age = (now - lastScan) / 1000
	scanButton.disabled = !client.model.ship.id or age < 1
	display.draw(client.model.ship,client.model.signal,now/1000,age,angle)
	requestAnimationFrame(paint)

connect()
requestAnimationFrame(paint)

