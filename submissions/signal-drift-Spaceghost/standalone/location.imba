import http from 'node:http'
import { randomBytes } from 'node:crypto'
import WebSocket, { WebSocketServer } from 'ws'
import dc from 'node-datachannel'

const env = process.env
const app = http.createServer(do(req,res) res.writeHead(404).end())
const rtc = new WebSocketServer({noServer: true, maxPayload: 65536, perMessageDeflate: false})
const base = env.GAME_LINK_WS or 'ws://127.0.0.1:8093'
const config = {iceServers: JSON.parse(env.GATEWAY_ICE or '[]'),portRangeBegin: Number(env.ICE_PORT_MIN or 42000),portRangeEnd: Number(env.ICE_PORT_MAX or 42100),maxMessageSize: 65536,enableIceUdpMux: true}
if env.ICE_BIND
	config.bindAddress = env.ICE_BIND
app.on('upgrade',do(req,sock,head)
	const m = /^\/rtc\/([a-f0-9]{48})$/.exec(req.url)
	unless m
		return sock.destroy()
	rtc.handleUpgrade(req,sock,head,do(ws) rtc.emit('connection',ws,m[1]))
)
rtc.on('connection',do(ws,token)
	const opts = {perMessageDeflate: false, headers: {}}
	if env.LINK_SECRET
		opts.headers.authorization = 'Bearer ' + env.LINK_SECRET
	const link = new WebSocket(base + '/link/' + token,opts)
	let peer = null
	let move = null
	let snapshots = null
	let closed = false
	def signal(msg)
		if ws.readyState == WebSocket.OPEN
			ws.send(JSON.stringify(msg))
	def stop
		return if closed
		closed = true
		clearTimeout(timer)
		if ws.readyState < WebSocket.CLOSING
			ws.close()
		if link.readyState < WebSocket.CLOSING
			link.close()
		if peer
			peer.close()
	const timer = setTimeout(stop,15000)
	def ready
		if move and move.isOpen() and snapshots and snapshots.isOpen()
			link.send('ready')
	link.on('open',do
		peer = new dc.PeerConnection(randomBytes(6).toString('hex'),config)
		peer.onLocalDescription(do(sdp,type) signal({description: {sdp: sdp,type: type}}))
		peer.onLocalCandidate(do(candidate,mid) signal({candidate: {candidate: candidate,sdpMid: mid}}))
		peer.onStateChange(do(state)
			if state == 'failed' or state == 'closed'
				stop()
		)
		peer.onDataChannel(do(channel)
			const label = channel.getLabel()
			if label == 'movement' and !move
				move = channel
				move.onMessage(do(buf)
					if typeof buf != 'string' and buf.byteLength == 15 and link.readyState == WebSocket.OPEN
						link.send(buf,{binary: true})
				)
			elif label == 'locations' and !snapshots
				snapshots = channel
			else
				return channel.close()
			channel.onOpen(ready)
			channel.onClosed(stop)
			channel.onError(stop)
			ready()
		)
		signal({offer: true})
	)
	ws.on('message',do(data,isBinary)
		if !peer or isBinary
			return stop()
		try
			const msg = JSON.parse(data.toString())
			if msg.description and msg.description.type == 'offer'
				peer.setRemoteDescription(msg.description.sdp,'offer')
			elif msg.candidate
				peer.addRemoteCandidate(msg.candidate.candidate,msg.candidate.sdpMid or '0')
		catch err
			stop()
	)
	link.on('message',do(data,isBinary)
		if !isBinary and data.toString() == 'active'
			clearTimeout(timer)
			signal({active: true})
		elif isBinary and snapshots and snapshots.isOpen() and snapshots.bufferedAmount() < 131072
			snapshots.sendMessageBinary(data)
	)
	link.on('error',stop)
	link.on('close',stop)
	ws.on('close',stop)
	ws.on('error',stop)
)
app.listen(Number(env.LOCATION_PORT or 8092),env.LOCATION_HOST or '127.0.0.1')
