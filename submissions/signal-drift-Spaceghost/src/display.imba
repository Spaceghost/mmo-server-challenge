import material from './material.mjs'

def shader(gl, kind, text)
	const obj = gl.createShader(kind)
	gl.shaderSource(obj, text)
	gl.compileShader(obj)
	unless gl.getShaderParameter(obj, gl.COMPILE_STATUS)
		throw new Error(gl.getShaderInfoLog(obj))
	return obj

export def program(gl, vertex, fragment)
	const result = gl.createProgram()
	for [kind, source] in [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]
		const compiled = shader(gl, kind, source)
		gl.attachShader(result, compiled)
		gl.deleteShader(compiled)
	gl.linkProgram(result)
	unless gl.getProgramParameter(result, gl.LINK_STATUS)
		throw new Error(gl.getProgramInfoLog(result))
	const loc = {program: result}
	for key in ['eye','res','zoom','clock','beacon','dpr','towers','hostile','lane','mode']
		loc[key] = gl.getUniformLocation(result,key)
	return loc

export def createDisplay(canvas, fallback)
	const view = {canvas: canvas, fallback: fallback, flat: fallback.getContext('2d'), points: new Float32Array(128), count: 0}

	def open
		try
			const gl = view.canvas.getContext('webgl2',{alpha: false, antialias: false, depth: false})
			if gl
				view.floor = program(gl,material.vertex,material.fragment)
				view.patrons = program(gl,material.patron_vertex,material.patron_fragment)
				view.buffer = gl.createBuffer()
				view.gl = gl
				view.dirty = true
		catch error
			console.error(error)
			view.gl = null
		view.fallback.hidden = !!view.gl

	def update(me, contacts)
		let i = 4
		view.points[0] = me.x
		view.points[1] = me.y
		view.points[2] = 1
		view.points[3] = me.inside
		let xs = contacts
		while xs.tail
			const p = xs.head
			if p.visible
				if i + 4 > view.points.length
					const grown = new Float32Array(view.points.length * 2)
					grown.set(view.points)
					view.points = grown
				view.points[i] = p.x
				view.points[i+1] = p.y
				view.points[i+2] = 0
				view.points[i+3] = p.flags
				i += 4
			xs = xs.tail
		view.count = me.id ? i / 4 : 0
		view.dirty = true

	def draw(me, sig)
		const dpr = Math.min(window.devicePixelRatio or 1, 2)
		const canvas = view.gl ? view.canvas : view.fallback
		const w = Math.max(1,Math.round(canvas.clientWidth * dpr))
		const h = Math.max(1,Math.round(canvas.clientHeight * dpr))
		if canvas.width != w or canvas.height != h
			canvas.width = w
			canvas.height = h
		const zoom = Math.min(w,h) / 490
		if view.gl
			const gl = view.gl
			gl.viewport(0,0,w,h)
			gl.disable(gl.BLEND)
			const floor = view.floor
			gl.useProgram(floor.program)
			gl.uniform2f(floor.eye,me.x,me.y)
			gl.uniform2f(floor.res,w,h)
			gl.uniform2f(floor.beacon,sig.bx,sig.by)
			gl.uniform1f(floor.zoom,zoom)
			gl.drawArrays(gl.TRIANGLES,0,3)
			const patrons = view.patrons
			gl.useProgram(patrons.program)
			gl.uniform2f(patrons.eye,me.x,me.y)
			gl.uniform2f(patrons.res,w,h)
			gl.uniform1f(patrons.zoom,zoom)
			gl.uniform1f(patrons.dpr,dpr)
			gl.bindBuffer(gl.ARRAY_BUFFER,view.buffer)
			if view.dirty
				gl.bufferData(gl.ARRAY_BUFFER,view.points.subarray(0,view.count * 4),gl.DYNAMIC_DRAW)
				view.dirty = false
			gl.enableVertexAttribArray(0)
			gl.vertexAttribPointer(0,4,gl.FLOAT,false,0,0)
			gl.enable(gl.BLEND)
			gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA)
			gl.drawArrays(gl.POINTS,0,view.count)
			gl.disableVertexAttribArray(0)
		else
			const ctx = view.flat
			ctx.fillStyle = '#123b2c'
			ctx.fillRect(0,0,w,h)
			ctx.strokeStyle = '#cb9251'
			ctx.beginPath()
			ctx.arc(w / 2 + (sig.bx - me.x) * zoom,h / 2 + (sig.by - me.y) * zoom,200 * zoom,0,2 * Math.PI)
			ctx.stroke()
			for i in [0...view.count]
				ctx.fillStyle = i == 0 ? '#a4ffde' : '#86bee5'
				const r = i == 0 ? 5 * dpr : 3 * dpr
				ctx.fillRect(w / 2 + (view.points[i*4] - me.x) * zoom - r,h / 2 + (view.points[i*4+1] - me.y) * zoom - r,2*r,2*r)

		return

	canvas.addEventListener('webglcontextlost', do(e)
		e.preventDefault()
		view.gl = null
		fallback.hidden = false
	)
	canvas.addEventListener('webglcontextrestored',open)
	open()
	return {update: update, draw: draw, nearby: do Math.max(0,view.count - 1)}
