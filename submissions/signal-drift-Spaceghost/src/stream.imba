import game from './client.mjs'

# Complete bridge frames are decoded directly from the WebSocket ArrayBuffer.
# Copy only a trailing partial frame. Its two-byte length caps retained data.
export def receive(stream, client, bytes)
	if stream.tail
		const joined = new Uint8Array(stream.tail.length + bytes.length)
		joined.set(stream.tail)
		joined.set(bytes,stream.tail.length)
		bytes = joined
	const next = game.feed(client,bytes,bytes.length)
	stream.tail = next.consumed < bytes.length ? bytes.slice(next.consumed) : null
	return next
