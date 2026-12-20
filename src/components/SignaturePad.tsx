import { useEffect, useRef, useState } from 'react'
import { Eraser } from '@phosphor-icons/react'

/** Finger/stylus signature on a canvas. Emits a PNG data URL, or null when cleared. */
export function SignaturePad({ onChange, label }: { onChange: (dataUrl: string | null) => void; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const drawing = useRef(false)
  const last = useRef<{ x: number; y: number } | null>(null)
  const [empty, setEmpty] = useState(true)

  const value = useRef<string | null>(null)

  useEffect(() => {
    const c = canvas.current!
    let lastWidth = 0
    const setup = () => {
      const r = c.getBoundingClientRect()
      // Keyboards and toolbars change the height of the viewport on phones;
      // only a real width change needs a new backing store.
      if (Math.round(r.width) === lastWidth) return
      lastWidth = Math.round(r.width)
      const dpr = window.devicePixelRatio || 1
      c.width = Math.round(r.width * dpr)
      c.height = Math.round(r.height * dpr)
      const ctx = c.getContext('2d')!
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.lineWidth = 2.5
      if (value.current) {
        const img = new Image()
        img.onload = () => ctx.drawImage(img, 0, 0, r.width, r.height)
        img.src = value.current
      }
    }
    setup()
    const ro = new ResizeObserver(setup)
    ro.observe(c)
    return () => ro.disconnect()
  }, [])

  const emit = (v: string | null) => {
    value.current = v
    onChange(v)
  }

  const pos = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  const ink = () => getComputedStyle(canvas.current!).color

  return (
    <div className="sigpad">
      <canvas
        ref={canvas}
        aria-label={label}
        role="img"
        onPointerDown={(e) => {
          canvas.current!.setPointerCapture(e.pointerId)
          drawing.current = true
          last.current = pos(e)
          const ctx = canvas.current!.getContext('2d')!
          ctx.strokeStyle = ink()
          ctx.fillStyle = ink()
          ctx.beginPath()
          ctx.arc(last.current.x, last.current.y, 1.2, 0, Math.PI * 2)
          ctx.fill()
        }}
        onPointerMove={(e) => {
          if (!drawing.current || !last.current) return
          const p = pos(e)
          const ctx = canvas.current!.getContext('2d')!
          ctx.beginPath()
          ctx.moveTo(last.current.x, last.current.y)
          ctx.lineTo(p.x, p.y)
          ctx.stroke()
          last.current = p
        }}
        onPointerUp={() => {
          if (!drawing.current) return
          drawing.current = false
          last.current = null
          setEmpty(false)
          emit(canvas.current!.toDataURL('image/png'))
        }}
        onPointerCancel={() => {
          drawing.current = false
        }}
      />
      {empty && <span className="sigpad-hint" aria-hidden="true">Sign above the line</span>}
      <span className="sigpad-line" aria-hidden="true" />
      <button
        type="button"
        className="sigpad-clear"
        disabled={empty}
        onClick={() => {
          const c = canvas.current!
          const ctx = c.getContext('2d')!
          ctx.save()
          ctx.setTransform(1, 0, 0, 1, 0, 0)
          ctx.clearRect(0, 0, c.width, c.height)
          ctx.restore()
          setEmpty(true)
          emit(null)
        }}
      >
        <Eraser size={18} aria-hidden="true" />
        Clear
      </button>
    </div>
  )
}
