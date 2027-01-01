'use client'

/**
 * El calendario del día, a cuadros: las horas a la izquierda y cada cosa como un bloque de su hora a su hora.
 *
 * - Tocar un hueco crea; con el ratón se puede arrastrar para decir de qué hora a qué hora, y con el dedo, igual tras
 *   mantener pulsado (si no, se desliza el día).
 * - Un bloque se mueve arrastrándolo (con el dedo, manteniendo pulsado) y se estira por abajo.
 *
 * Mientras se arrastra, el bloque va pegado al dedo escribiendo en su estilo, sin pasar por React; al soltar, cae en
 * el cuarto de hora más cercano y entonces se guarda. Las cuentas están en lib/plan/day-grid.ts.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { Repeat } from 'lucide-react'
import { DAY_MINUTES, dragged, MIN_SHOWN, moved, resized, tapped, withColumns, type GridBlock, type Placed } from '@/lib/plan/day-grid'
import { toClock } from '@/lib/plan/dayplan'
import { Check, tick } from './ui'

export interface Range {
  from: number
  to: number
}

/** Lo que mide una hora: en el calendario entero y en el trozo de Hoy. */
const HOUR = 64
const PEEK_HOUR = 52
/** Con el dedo, lo que hay que mantener pulsado para coger un bloque. */
const HOLD_MS = 300
const EDGE = 52
const SETTLE_MS = 160

const rangeText = ({ from, to }: Range) => `${toClock(from)} – ${toClock(to)}`

/** Las horas y sus líneas, de `from` a `to`. */
function Hours({ from, to, hour }: Range & { hour: number }) {
  const list = Array.from({ length: (to - from) / 60 + 1 }, (_, i) => from + i * 60)
  return (
    <div className="cal-hours" aria-hidden>
      {list.map((m) => (
        <span key={m} style={{ top: ((m - from) / 60) * hour }}>{toClock(m)}</span>
      ))}
    </div>
  )
}

function Block({ block, start, hour, now, selected, onOpen, handle }: { block: Placed<GridBlock>; start: number; hour: number; now: number | null; selected?: boolean; onOpen: () => void; handle?: boolean }) {
  const height = blockHeight(block, hour)
  const size = height < 24 ? 'tiny' : height < 46 ? 'short' : ''
  const past = now !== null && block.to <= now && !block.done
  return (
    <div
      className={`cal-block ${size} ${block.done ? 'is-done' : ''} ${past ? 'is-past' : ''} ${selected ? 'selected' : ''}`}
      data-key={block.key}
      style={{ top: ((block.from - start) / 60) * hour, height, left: `${(block.col / block.cols) * 100}%`, width: `calc(${100 / block.cols}% - 3px)`, ...(block.color ? { '--c': block.color } : {}) } as CSSProperties}
    >
      <button type="button" className="cal-face" onClick={onOpen} aria-label={`${block.title}, de ${toClock(block.from)} a ${toClock(block.to)}${block.done ? ', hecho' : ''}`}>
        <span className="cal-name">
          {block.done && <span className="cal-check" aria-hidden><Check size={9} /></span>}
          {block.title}
          {block.repeats && <Repeat size={11} strokeWidth={2.4} aria-hidden />}
        </span>
        <span className="cal-when">{rangeText(block)}</span>
      </button>
      {handle && <span className="cal-handle" data-handle aria-hidden />}
    </div>
  )
}

const blockHeight = ({ from, to }: Range, hour: number) => (Math.max(MIN_SHOWN, to - from) / 60) * hour - 2

const NowLine = ({ at, start, hour }: { at: number; start: number; hour: number }) => <span className="cal-now" style={{ top: ((at - start) / 60) * hour }} aria-hidden />

/** El trozo del día que se enseña en Hoy: solo para verlo; tocarlo abre el calendario. */
export function DayPeek({ blocks, from, to, now, onOpen }: Range & { blocks: readonly GridBlock[]; now: number; onOpen: () => void }) {
  const shown = withColumns(blocks).filter((b) => b.to > from && b.from < to)
  return (
    <div className="cal-grid cal-peek" style={{ height: ((to - from) / 60) * PEEK_HOUR }}>
      <Hours from={from} to={to} hour={PEEK_HOUR} />
      <div className="cal-lane" onClick={(e) => e.target === e.currentTarget && onOpen()}>
        {shown.map((b) => <Block key={b.key} block={b} start={from} hour={PEEK_HOUR} now={now} onOpen={onOpen} />)}
        {now >= from && now <= to && <NowLine at={now} start={from} hour={PEEK_HOUR} />}
      </div>
    </div>
  )
}

interface Gesture {
  kind: 'move' | 'resize' | 'create'
  pointer: number
  touch: boolean
  active: boolean
  block?: GridBlock
  el?: HTMLElement
  /** Dónde empezó, en minutos del día. */
  at: number
  startY: number
  startScroll: number
  y: number
  next: Range
  hold?: ReturnType<typeof setTimeout>
  frame?: number
}

interface Dropped {
  date: string
  key: string
  was: Range
  now: Range
}

/** Si ese bloque aún viene con la hora de antes de soltarlo. */
const waiting = (d: Dropped | null, b: GridBlock, date: string) => !!d && d.date === date && d.key === b.key && b.from === d.was.from && b.to === d.was.to

/** El día entero, para organizarlo. */
export function DayGrid({ date, blocks, now, selected, draft, onSelect, onOpen, onCreate, onChange, children }: {
  date: string
  blocks: readonly GridBlock[]
  /** La hora de ahora si es hoy; null si es otro día. */
  now: number | null
  selected: string | null
  /** El hueco que se está rellenando en la ficha. */
  draft: Range | null
  onSelect: (key: string | null) => void
  onOpen: (block: GridBlock) => void
  onCreate: (range: Range) => void
  onChange: (block: GridBlock, range: Range) => Promise<unknown>
  children?: ReactNode
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const lane = useRef<HTMLDivElement>(null)
  const ghost = useRef<HTMLDivElement>(null)
  const pill = useRef<HTMLDivElement>(null)
  const gesture = useRef<Gesture | null>(null)
  const skipClick = useRef(false)
  const lastTouch = useRef(false)
  /** Recién soltado y aún sin guardar: se ve ya en su sitio. Solo vale ese día y hasta que llega el dato nuevo. */
  const [dropped, setDropped] = useState<Dropped | null>(null)
  const shown = useMemo(() => withColumns(blocks.map((b) => (waiting(dropped, b, date) ? { ...b, ...dropped!.now } : b))), [blocks, dropped, date])
  useEffect(() => {
    if (dropped && !blocks.some((b) => waiting(dropped, b, date))) setDropped(null)
  }, [blocks, dropped, date])

  // Al abrir un día: hoy, por donde vas; otro, por lo primero que tenga.
  const first = useRef({ blocks, now })
  first.current = { blocks, now }
  useLayoutEffect(() => {
    const { blocks: list, now: at } = first.current
    const from = at !== null ? at - 75 : list.length ? Math.min(...list.map((b) => b.from)) - 45 : 8 * 60 - 20
    if (scroller.current) scroller.current.scrollTop = Math.max(0, (from / 60) * HOUR)
  }, [date])

  // Lo que se acaba de poner, a la vista.
  const present = !!selected && shown.some((b) => b.key === selected)
  useEffect(() => {
    if (!present || gesture.current) return
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    lane.current?.querySelector(`[data-key="${CSS.escape(selected!)}"]`)?.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' })
  }, [selected, present])

  const latest = useRef({ date, onSelect, onCreate, onChange })
  useEffect(() => {
    latest.current = { date, onSelect, onCreate, onChange }
  })

  const showPill = (range: Range) => {
    if (!pill.current) return
    pill.current.textContent = rangeText(range)
    pill.current.style.transform = `translateY(${(range.from / 60) * HOUR - 34}px)`
    pill.current.style.opacity = '1'
  }

  /** Pinta dónde está el bloque ahora mismo, pegado al dedo. */
  const paint = useCallback(() => {
    const g = gesture.current
    if (!g?.active || !scroller.current) return
    const px = g.y - g.startY + scroller.current.scrollTop - g.startScroll
    const by = (px / HOUR) * 60
    if (g.kind === 'create') {
      g.next = dragged(g.at, g.at + by)
      if (ghost.current) Object.assign(ghost.current.style, { opacity: '1', top: `${(g.next.from / 60) * HOUR}px`, height: `${blockHeight(g.next, HOUR)}px` })
    } else if (g.block && g.el) {
      const { from, to } = g.block
      if (g.kind === 'move') {
        const free = Math.max(-from, Math.min(DAY_MINUTES - to, by))
        g.next = moved(g.block, by)
        g.el.style.transform = `translateY(${(free / 60) * HOUR}px)`
      } else {
        g.next = resized(g.block, by)
        g.el.style.height = `${blockHeight({ from, to: Math.max(from + 10, Math.min(DAY_MINUTES, to + by)) }, HOUR)}px`
      }
    }
    showPill(g.next)
  }, [])

  const finish = useCallback((keep: boolean) => {
    const g = gesture.current
    if (!g) return
    gesture.current = null
    clearTimeout(g.hold)
    if (g.frame) cancelAnimationFrame(g.frame)
    if (!g.active) return
    skipClick.current = true
    setTimeout(() => (skipClick.current = false), 60)
    if (pill.current) pill.current.style.opacity = '0'
    lane.current?.removeAttribute('data-dragging')

    if (g.kind === 'create') {
      if (keep) flushSync(() => latest.current.onCreate(g.next))
      if (ghost.current) ghost.current.style.opacity = '0'
      return
    }
    const { el, block } = g
    if (!el || !block) return
    const was = { from: block.from, to: block.to }
    const next = keep ? g.next : was
    // Los de ahora: si cambias de día mientras cae, se guarda en el día en que lo has soltado.
    const { date: day, onChange: save } = latest.current
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!calm) el.style.transition = `transform ${SETTLE_MS}ms var(--ease-out), height ${SETTLE_MS}ms var(--ease-out)`
    if (g.kind === 'move') el.style.transform = `translateY(${((next.from - was.from) / 60) * HOUR}px)`
    else el.style.height = `${blockHeight(next, HOUR)}px`
    setTimeout(
      () => {
        const changed = next.from !== was.from || next.to !== was.to
        // En el mismo instante: React lo pone en su sitio nuevo y se quita lo escrito a mano. Así no parpadea.
        if (changed) flushSync(() => setDropped({ date: day, key: block.key, was, now: next }))
        Object.assign(el.style, { transition: '', transform: '', height: `${blockHeight(next, HOUR)}px` })
        el.removeAttribute('data-dragging')
        if (changed) void save(block, next).catch(() => setDropped(null))
      },
      calm ? 0 : SETTLE_MS,
    )
  }, [])

  const activate = useCallback(() => {
    const g = gesture.current
    if (!g || g.active || !scroller.current) return
    g.active = true
    g.startScroll = scroller.current.scrollTop
    g.startY = g.y
    if (g.touch) tick()
    g.el?.setAttribute('data-dragging', '')
    lane.current?.setAttribute('data-dragging', '')
    latest.current.onSelect(g.block?.key ?? null)
    paint()
    // Cerca del borde de arriba o de abajo, el día se desliza solo.
    const loop = () => {
      const box = scroller.current?.getBoundingClientRect()
      if (gesture.current !== g || !box) return
      const over = g.y < box.top + EDGE ? g.y - box.top - EDGE : g.y > box.bottom - EDGE ? g.y - box.bottom + EDGE : 0
      if (over) {
        scroller.current!.scrollTop += Math.max(-10, Math.min(10, over / 5))
        paint()
      }
      g.frame = requestAnimationFrame(loop)
    }
    g.frame = requestAnimationFrame(loop)
  }, [paint])

  // El resto del gesto se escucha en toda la ventana: el dedo puede salirse del calendario.
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const g = gesture.current
      if (!g || e.pointerId !== g.pointer) return
      g.y = e.clientY
      if (g.active) return paint()
      const far = Math.abs(g.y - g.startY)
      if (g.touch) {
        if (far > 8) finish(false)
      } else if (far > 4) {
        const y = g.startY
        activate()
        g.startY = y
        paint()
      }
    }
    const up = (e: PointerEvent) => e.pointerId === gesture.current?.pointer && finish(true)
    const cancel = (e: PointerEvent) => e.pointerId === gesture.current?.pointer && finish(false)
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !gesture.current?.active) return
      e.stopImmediatePropagation()
      finish(false)
    }
    // Con un bloque cogido, el dedo lo mueve a él, no a la página.
    const touch = (e: TouchEvent) => {
      if (gesture.current?.active && e.cancelable) e.preventDefault()
    }
    const el = scroller.current
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('keydown', key, true)
    el?.addEventListener('touchmove', touch, { passive: false })
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
      window.removeEventListener('keydown', key, true)
      el?.removeEventListener('touchmove', touch)
      clearTimeout(gesture.current?.hold)
      if (gesture.current?.frame) cancelAnimationFrame(gesture.current.frame)
      gesture.current = null
    }
  }, [activate, finish, paint])

  const minuteAt = (clientY: number) => ((clientY - (lane.current?.getBoundingClientRect().top ?? 0)) / HOUR) * 60

  const down = (e: React.PointerEvent) => {
    lastTouch.current = e.pointerType === 'touch'
    if (gesture.current || e.button !== 0) return
    const target = e.target as HTMLElement
    const el = target.closest<HTMLElement>('[data-key]') ?? undefined
    const block = el && shown.find((b) => b.key === el.dataset.key)
    const handle = !!target.closest('[data-handle]')
    const touch = e.pointerType === 'touch'
    const at = minuteAt(e.clientY)
    gesture.current = { kind: block ? (handle ? 'resize' : 'move') : 'create', pointer: e.pointerId, touch, active: false, block, el, at, startY: e.clientY, startScroll: 0, y: e.clientY, next: block ?? dragged(at, at) }
    if (touch && handle) activate()
    else if (touch) gesture.current.hold = setTimeout(activate, HOLD_MS)
  }

  return (
    <div className="cal-scroll" ref={scroller}>
      <div className="cal-grid" style={{ height: 24 * HOUR }}>
        <Hours from={0} to={DAY_MINUTES} hour={HOUR} />
        <div
          className="cal-lane"
          ref={lane}
          onPointerDown={down}
          onContextMenu={(e) => lastTouch.current && e.preventDefault()}
          onClickCapture={(e) => {
            if (!skipClick.current) return
            skipClick.current = false
            e.stopPropagation()
            e.preventDefault()
          }}
          onClick={(e) => {
            if (e.target !== e.currentTarget) return
            if (selected && lastTouch.current) onSelect(null)
            else onCreate(tapped(minuteAt(e.clientY), blocks))
          }}
        >
          {shown.map((b) => <Block key={b.key} block={b} start={0} hour={HOUR} now={now} selected={b.key === selected} onOpen={() => onOpen(b)} handle={!b.done} />)}
          {draft && <div className="cal-ghost" style={{ opacity: 1, top: (draft.from / 60) * HOUR, height: blockHeight(draft, HOUR) }} aria-hidden />}
          <div className="cal-ghost" ref={ghost} aria-hidden />
          <div className="cal-pill" ref={pill} aria-hidden />
          {now !== null && <NowLine at={now} start={0} hour={HOUR} />}
        </div>
      </div>
      {children}
    </div>
  )
}
