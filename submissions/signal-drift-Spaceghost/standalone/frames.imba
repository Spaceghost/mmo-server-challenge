# Forward contiguous runs of frames as views into the upstream buffer.
export def splitter()
	let tail = null
	return do(bytes, classify, emit)
		if tail
			bytes = Buffer.concat([tail,bytes])
			tail = null
		let start = 0
		let i = 0
		let route = -1
		while i + 2 <= bytes.length
			const length = bytes.readUInt16LE(i)
			if length == 0
				throw new Error('zero frame length')
			if i + 2 + length > bytes.length
				break
			const next = classify(bytes[i + 2],bytes,i,length)
			if next != route
				if i > start and route >= 0
					emit(route,bytes.subarray(start,i))
				start = i
				route = next
			i += 2 + length
		if i > start and route >= 0
			emit(route,bytes.subarray(start,i))
		if i < bytes.length
			tail = Buffer.from(bytes.subarray(i))
