# Offered exclusively by the standalone game gateway. Casino actions stay
# on their reliable game connection throughout ICE negotiation and fallback.
export def locations(options, onSnapshot, onChange)
	let peer = null
	let signal = null
	let move = null
	let active = false
	let closed = false
	let timer = null
	let attempt = 0
	def reset
		const wasActive = active
		active = false
		const old = signal
		signal = null
		if old and old.readyState < WebSocket.CLOSING
			old.close()
		if peer
			peer.close()
			peer = null
		move = null
		if wasActive
			onChange(false)
	def open
		return if closed
		const ws = new WebSocket(options.location)
		signal = ws
		const pc = new RTCPeerConnection({iceServers: options.ice or []})
		peer = pc
		move = pc.createDataChannel('movement',{ordered: true})
		const snap = pc.createDataChannel('locations',{ordered: false,maxRetransmits: 0})
		snap.binaryType = 'arraybuffer'
		snap.onmessage = do(e)
			if peer == pc
				onSnapshot(new Uint8Array(e.data))
		let queue = Promise.resolve()
		const early = []
		def post(value)
			if ws.readyState == WebSocket.OPEN
				ws.send(JSON.stringify(value))
		def failed
			if signal != ws or closed
				return
			reset()
			attempt += 1
			timer = setTimeout(open,Math.min(10000,500 * attempt))
		pc.onicecandidate = do(e)
			if e.candidate
				post({candidate: e.candidate.toJSON()})
		pc.onconnectionstatechange = do
			if pc.connectionState == 'failed' or pc.connectionState == 'closed'
				failed()
		snap.onclose = failed
		move.onclose = failed
		ws.onmessage = do(e)
			const msg = JSON.parse(e.data)
			queue = queue.then(do
				if signal != ws
					return
				if msg.offer
					const offer = await pc.createOffer()
					post({description: offer})
					await pc.setLocalDescription(offer)
				elif msg.description
					await pc.setRemoteDescription(msg.description)
					for candidate in early
						await pc.addIceCandidate(candidate)
					early.length = 0
				elif msg.candidate
					if pc.remoteDescription
						await pc.addIceCandidate(msg.candidate)
					else
						early.push(msg.candidate)
				elif msg.active
					active = true
					attempt = 0
					onChange(true)
			).catch(failed)
		ws.onclose = failed
		ws.onerror = failed
	if window.RTCPeerConnection
		open()
	return {
		send: do(buf)
			if active and move and move.readyState == 'open'
				try
					move.send(buf)
					return true
				catch err
					return false
			return false
		close: do
			closed = true
			clearTimeout(timer)
			reset()
	}
