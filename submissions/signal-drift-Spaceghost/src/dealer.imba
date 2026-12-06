import material from './material.mjs'
import { program } from './display.js'

export def dealer(canvas, fallback)
	let gl = null
	let shader = null
	def open
		try
			gl = canvas.getContext('webgl2',{alpha: false,depth: false,antialias: false})
			if gl
				shader = program(gl,material.vertex,material.dealer_fragment)
		catch err
			gl = null
		fallback.hidden = !!gl
	canvas.addEventListener('webglcontextlost',do(e)
		e.preventDefault()
		gl = null
		fallback.hidden = false
	)
	canvas.addEventListener('webglcontextrestored',open)
	open()
	return do(hand,selected,time)
		unless gl
			return
		const dpr = Math.min(window.devicePixelRatio or 1,2)
		const w = Math.max(1,Math.round(canvas.clientWidth * dpr))
		const h = Math.max(1,Math.round(canvas.clientHeight * dpr))
		if canvas.width != w or canvas.height != h
			canvas.width = w
			canvas.height = h
		gl.viewport(0,0,w,h)
		gl.useProgram(shader.program)
		gl.uniform2f(shader.res,w,h)
		gl.uniform1f(shader.clock,time)
		gl.uniform1f(shader.towers,hand.towers)
		gl.uniform1f(shader.hostile,hand.status == 2 and hand.phase < 4 ? Math.min(6,1 + Math.floor(hand.wave / 2) + hand.phase % 2) : 0)
		gl.uniform1f(shader.lane,hand.lane)
		gl.uniform1f(shader.mode,selected)
		gl.drawArrays(gl.TRIANGLES,0,3)
