// Graph coordinates are fractional UTC days, independent of screen size.
export function graphRange(start, span, min, max) {
  span = Math.min(max - min, Math.max(1 / 24, span))
  const a = Math.max(min, Math.min(start, max - span))
  return [a, a + span]
}
export function zoomRange([a, b], fraction, factor, min, max, limit) {
  const span = Math.min(limit, Math.max(1 / 24, (b - a) * factor))
  return graphRange(a + fraction * (b - a - span), span, min, max)
}
export function graphNavigation(chart, { left, width, min, max, limit, initial, render, choose }) {
  let view = initial,
    drag,
    frame,
    blocked = false
  const at = (e) =>
    (new DOMPoint(e.clientX, e.clientY).matrixTransform(chart.getScreenCTM().inverse()).x - left) / width
  const update = (range) => {
    view = range
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = 0
        if (chart.isConnected) render(...view)
      })
  }
  chart.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
      const f = Math.max(0, Math.min(1, at(e)))
      if (!e.deltaY || drag) return
      const pixels = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 500 : 1)
      update(zoomRange(view, f, Math.exp(Math.max(-1, Math.min(1, pixels / 320))), min, max, limit))
    },
    { passive: false },
  )
  chart.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || drag) return
    if (e.detail !== 2) blocked = false
    drag = { id: e.pointerId, x: e.clientX, at: at(e), view }
    chart.setPointerCapture(e.pointerId)
  })
  const move = (e) => {
    if (!drag || drag.id !== e.pointerId) return
    if (!drag.moved && Math.abs(e.clientX - drag.x) < 3) return
    blocked = drag.moved = true
    chart.classList.add('panning')
    const [a, b] = drag.view
    update(graphRange(a + (drag.at - at(e)) * (b - a), b - a, min, max))
  }
  chart.addEventListener('pointermove', move)
  const stop = (e) => {
    if (drag?.id !== e.pointerId) return
    if (e.type === 'pointerup') move(e)
    drag = null
    chart.classList.remove('panning')
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) chart.addEventListener(type, stop)
  chart.addEventListener('dblclick', (e) => {
    const f = at(e)
    if (e.button !== 0 || blocked || f < 0 || f > 1) return
    e.preventDefault()
    choose(view[0] + f * (view[1] - view[0]))
  })
  return {
    reset(range) {
      cancelAnimationFrame(frame)
      frame = 0
      view = range
    },
  }
}
