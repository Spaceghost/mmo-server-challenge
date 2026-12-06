import http from 'node:http'
import { randomBytes } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import WebSocket, { WebSocketServer } from 'ws'
import { splitter } from './frames.js'

const env = process.env
const web = env.WEB_ROOT or fileURLToPath(new URL('../../web/',import.meta.url))
const bridge = env.BRIDGE_WS or 'ws://127.0.0.1:8090/ws'
const sessions = new Map()
const games = new WebSocketServer({noServer: true, perMessageDeflate: false, maxPayload: 131072})
const links = new WebSocketServer({noServer: true, perMessageDeflate: false, maxPayload: 8192})
const mime = {'/': 'text/html', '/index.html': 'text/html', '/casino.css': 'text/css', '/casino.js': 'text/javascript'}

def binary(ws, buf)
	if ws.readyState == WebSocket.OPEN
		ws.send(buf,{binary: true,compress: false})

def closeWS(ws)
	if ws and ws.readyState < WebSocket.CLOSING
		ws.close()

const publicServer = http.createServer(do(req,res)
	const path = new URL(req.url,'http://localhost').pathname
	if !Object.hasOwn(mime,path) or req.method != 'GET'
		res.writeHead(404)
		return res.end()
	res.setHeader('content-type',mime[path])
	const file = createReadStream(resolve(web,path == '/' ? 'index.html' : path.slice(1)))
	file.on('error',do
		res.statusCode = 404
		res.end()
	)
	file.pipe(res)
)
publicServer.on('upgrade',do(req,sock,head)
	if req.url != '/ws'
		return sock.destroy()
	games.handleUpgrade(req,sock,head,do(ws) games.emit('connection',ws,req))
)

games.on('connection',do(client,req)
	const token = randomBytes(24).toString('hex')
	const upstream = new WebSocket(bridge,{perMessageDeflate: false})
	const session = {link: null, active: false, latestMove: null, client: client, upstream: upstream}
	sessions.set(token,session)
	const pending = []
	let queued = 0
	const ingest = splitter()
	const outgoing = splitter()
	def write(bytes)
		if upstream.readyState == WebSocket.OPEN
			binary(upstream,bytes)
		elif upstream.readyState == WebSocket.CONNECTING
			queued += bytes.length
			if queued > 65536
				return closeWS(client)
			pending.push(bytes)
	def freshMove(bytes,i,length)
		if length != 13
			return false
		const seq = bytes.readUInt32LE(i + 3)
		if session.latestMove != null
			const step = (seq - session.latestMove) >>> 0
			if step == 0 or step >= 2147483648
				return false
		session.latestMove = seq
		return true
	session.move = do(bytes)
		if bytes.length == 15 and bytes.readUInt16LE(0) == 13 and bytes[2] == 2 and freshMove(bytes,0,13)
			write(bytes)
	const classifyInput = do(op,bytes,i,len) op == 2 and len == 13 and !freshMove(bytes,i,len) ? -1 : 0
	const classifyOutput = do(op) session.active and (op == 130 or op == 135) ? 1 : 0
	const forward = do(route,bytes)
		if route == 1 and session.link
			if session.link.bufferedAmount < 262144
				binary(session.link,bytes)
		else
			if client.bufferedAmount > 1048576
				return closeWS(client)
			binary(client,bytes)
	client.on('message',do(bytes,isBinary)
		if !isBinary
			return closeWS(client)
		try
			ingest(bytes,classifyInput,do(_,buf) write(buf))
		catch err
			closeWS(client)
	)
	upstream.on('open',do
		for packet in pending
			write(packet)
		pending.length = 0
	)
	upstream.on('message',do(bytes,isBinary)
		if isBinary
			try
				outgoing(bytes,classifyOutput,forward)
			catch err
				closeWS(client)
	)
	const dispose = do
		sessions.delete(token)
		closeWS(session.link)
		closeWS(upstream)
		closeWS(client)
	client.on('close',dispose)
	client.on('error',dispose)
	upstream.on('close',dispose)
	upstream.on('error',dispose)
	const host = new URL('http://' + req.headers.host).hostname
	const signal = env.LOCATION_PUBLIC_WS or ('ws://' + host + ':8092/rtc')
	client.send(JSON.stringify({location: signal + '/' + token, ice: JSON.parse(env.BROWSER_ICE or '[]')}))
)

const internal = http.createServer(do(req,res) res.writeHead(404).end())
const bind = env.LINK_HOST or '127.0.0.1'
if bind != '127.0.0.1' and bind != '::1' and !env.LINK_SECRET
	throw new Error('Set LINK_SECRET when exposing the inter-gateway link')
internal.on('upgrade',do(req,sock,head)
	const params = /^\/link\/([a-f0-9]{48})$/.exec(req.url)
	const session = params and sessions.get(params[1])
	if !session or session.link or (env.LINK_SECRET and req.headers.authorization != ('Bearer ' + env.LINK_SECRET))
		return sock.destroy()
	links.handleUpgrade(req,sock,head,do(ws)
		session.link = ws
		ws.on('message',do(data,isBinary)
			if isBinary and session.active
				session.move(data)
			elif !isBinary and data.toString() == 'ready'
				session.active = true
				ws.send('active')
		)
		const detach = do
			if session.link == ws
				session.active = false
				session.link = null
		ws.on('close',detach)
		ws.on('error',detach)
	)
)
internal.listen(Number(env.LINK_PORT or 8093),bind)
publicServer.listen(Number(env.GAME_PORT or 8091),env.GAME_HOST or '127.0.0.1')
