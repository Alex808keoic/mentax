'use client'

/**
 * Mini celebración al completar el día: un estallido corto de confeti que sale del anillo y cae con suavidad.
 * No bloquea nada (pointer-events: none), dura ~1,6 s y se borra solo. Con «reducir movimiento», solo vibra.
 */

const COLORS = ['--brand', '--brand-fill', '--success', '--warn', '--mood-1', '--mood-2']
const COUNT = 44
const LIFE = 1600

type Bit = { x: number; y: number; vx: number; vy: number; rot: number; vr: number; w: number; h: number; color: string; round: boolean; delay: number }

function cssColor(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#12a3b3'
}

export function celebrate(origin?: { x: number; y: number }) {
  try {
    navigator.vibrate?.([12, 70, 18, 70, 28])
  } catch {
    // Sin vibración, nada.
  }
  if (typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const canvas = document.createElement('canvas')
  canvas.className = 'confetti'
  canvas.setAttribute('aria-hidden', 'true')
  canvas.width = window.innerWidth * dpr
  canvas.height = window.innerHeight * dpr
  document.body.appendChild(canvas)
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    canvas.remove()
    return
  }
  ctx.scale(dpr, dpr)

  const ox = origin?.x ?? window.innerWidth / 2
  const oy = origin?.y ?? window.innerHeight * 0.3
  const palette = COLORS.map(cssColor)
  const bits: Bit[] = Array.from({ length: COUNT }, (_, i) => {
    // Hacia arriba en abanico, con algo de azar para que no parezca dibujado.
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 0.95
    const speed = 5.5 + Math.random() * 5
    const round = i % 4 === 0
    return {
      x: ox,
      y: oy,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      rot: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.35,
      w: round ? 5 : 4 + Math.random() * 3,
      h: round ? 5 : 7 + Math.random() * 4,
      color: palette[i % palette.length],
      round,
      delay: Math.random() * 90,
    }
  })

  const start = performance.now()
  let last = start
  const frame = (now: number) => {
    const t = now - start
    const dt = Math.min(2, (now - last) / 16.7)
    last = now
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight)
    for (const b of bits) {
      if (t < b.delay) continue
      b.vy += 0.22 * dt
      b.vx *= 0.985 ** dt
      b.vy *= 0.985 ** dt
      b.x += b.vx * dt
      b.y += b.vy * dt
      b.rot += b.vr * dt
      const fade = Math.max(0, 1 - Math.max(0, t - LIFE * 0.55) / (LIFE * 0.45))
      ctx.save()
      ctx.globalAlpha = fade
      ctx.translate(b.x, b.y)
      ctx.rotate(b.rot)
      ctx.fillStyle = b.color
      if (b.round) {
        ctx.beginPath()
        ctx.arc(0, 0, b.w / 2, 0, Math.PI * 2)
        ctx.fill()
      } else {
        // Papelito que gira: se estrecha y ensancha como si diera vueltas.
        const flip = Math.abs(Math.cos(b.rot * 2.2))
        ctx.fillRect(-b.w / 2, (-b.h / 2) * flip, b.w, b.h * flip)
      }
      ctx.restore()
    }
    if (t < LIFE) requestAnimationFrame(frame)
    else canvas.remove()
  }
  requestAnimationFrame(frame)
}
