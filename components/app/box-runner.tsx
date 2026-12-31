'use client'

import { useState, type CSSProperties } from 'react'
import { Bell, BellOff, ChevronDown, Minus, Pause, Play, Plus } from 'lucide-react'
import type { ActiveBox, BoxResult, TimeBox } from '@/lib/model'
import { boxClock, clockText, closeBox, EXTRA_MINUTES, minutesText, stepMinutes, unitOf } from '@/lib/plan/timebox'
import { discardBox, extendBox, pauseBox, resumeBox } from '@/lib/store/db'
import { useBackLayer } from '@/lib/navigation/use-back'
import { isMuted, primeSound, setMuted, useNow } from './box-alarm'
import { clock as hour } from './format'
import { BackButton, Check, Layer, Ring, tick } from './ui'

const RESULTS: { id: BoxResult; label: string; sub: string }[] = [
  { id: 'done', label: 'Hecho', sub: '' },
  { id: 'almost', label: 'Casi', sub: 'Con un rato corto lo acabas' },
  { id: 'missing', label: 'Me falta', sub: 'Necesita otro rato' },
]

const Dot = ({ color }: { color?: string }) => (color ? <span className="subj-dot" style={{ '--c': color } as CSSProperties} aria-hidden /> : null)

/** La caja en marcha, a pantalla completa: el tiempo que queda y nada más. Al terminar, cómo ha quedado. */
export function BoxRunner({ box, doneText, onMinimize, onFinish }: { box: ActiveBox; doneText: string; onMinimize: () => void; onFinish: (box: TimeBox) => void }) {
  const now = useNow(true, 500, box)
  const clock = boxClock(box, now)
  const [muted, setMutedState] = useState(isMuted)
  /** Lo dedicado al tocar «Terminar»; mientras se contesta, no sigue sumando. */
  const [closing, setClosing] = useState<number | null>(null)
  const [asked, setAsked] = useState<number | null>(null)
  const forced = box.mode === 'hard' && clock.ended
  const result = closing !== null || forced
  const back = () => (closing !== null && !forced ? setClosing(null) : onMinimize())
  useBackLayer(true, back)

  const stale = clock.stale

  const finish = (r: BoxResult) => {
    const spent = stale ? (asked ?? box.minutes) * 60_000 : (closing ?? clock.elapsed)
    tick()
    onFinish(closeBox(box, r, spent, Date.now()))
  }

  if (result) {
    return (
      <Layer className="box-layer" bare onClose={back} title="Cómo ha quedado">
        <div className="box-top">{forced ? <span /> : <BackButton onClick={back} label="Volver al reloj" />}</div>
        <div className="box-close">
          <p className="kicker">{forced ? 'Se acabó el tiempo' : box.title}</p>
          <h1>¿Cómo ha quedado?</h1>
          {box.goal && <p className="box-goal">Querías: {box.goal}</p>}
          {stale && (
            <div className="box-stale">
              <p>Parece que se quedó en marcha. ¿Cuánto has estado de verdad?</p>
              <div className="screen-stepper box-stepper">
                <button type="button" onClick={() => setAsked((v) => stepMinutes(v ?? box.minutes, -1))} aria-label="5 minutos menos"><Minus size={22} strokeWidth={2.2} /></button>
                <div><b>{minutesText(asked ?? box.minutes)}</b></div>
                <button type="button" onClick={() => setAsked((v) => stepMinutes(v ?? box.minutes, 1))} aria-label="5 minutos más"><Plus size={22} strokeWidth={2.2} /></button>
              </div>
            </div>
          )}
          <div className="box-results">
            {RESULTS.map((r) => (
              <button key={r.id} type="button" className={r.id} onClick={() => finish(r.id)}>
                <b>{r.label}</b>
                <span>{r.id === 'done' ? doneText : r.sub}</span>
              </button>
            ))}
          </div>
          <button type="button" className="btn-link box-discard" onClick={() => { setClosing(null); void discardBox() }}>No contar este rato</button>
        </div>
      </Layer>
    )
  }

  return (
    <Layer className={`box-layer ${clock.ended ? 'ended' : ''}`} bare onClose={back} title={box.title}>
      <div className="box-top">
        <button type="button" className="icon-btn" onClick={onMinimize} aria-label="Ver Mentax sin parar el reloj"><ChevronDown size={24} strokeWidth={2} aria-hidden /></button>
        <button
          type="button"
          className="icon-btn"
          aria-pressed={muted}
          aria-label={muted ? 'Activar el sonido del aviso' : 'Quitar el sonido del aviso'}
          onClick={() => {
            primeSound()
            setMuted(!muted)
            setMutedState(!muted)
          }}
        >
          {muted ? <BellOff size={20} strokeWidth={1.9} aria-hidden /> : <Bell size={20} strokeWidth={1.9} aria-hidden />}
        </button>
      </div>
      <div className="box-main">
        <div className="box-what">
          <h1><Dot color={box.color} />{box.title}</h1>
          {box.goal && <p className="box-goal">{box.goal}</p>}
        </div>
        <div className="box-ring">
          <Ring pct={100 - clock.pct} size={260} stroke={12} />
          <div>
            <b role="timer" aria-label={clock.ended ? `${clockText(clock.over, 'down')} de más` : `Quedan ${clockText(clock.left)}`}>{clock.ended ? `+${clockText(clock.over, 'down')}` : clockText(clock.left)}</b>
            <span>{clock.ended ? 'de más' : clock.paused ? 'En pausa' : `Hasta las ${hour(new Date(now + clock.left))}`}</span>
          </div>
        </div>
        <p className="box-note" role="status">{clock.ended ? 'Se acabó el tiempo. Ve cerrando.' : ''}</p>
      </div>
      <div className="box-actions">
        {clock.ended ? (
          <button type="button" className="btn-secondary" onClick={() => { primeSound(); void extendBox() }}>{EXTRA_MINUTES} minutos más</button>
        ) : (
          <button type="button" className="btn-secondary" onClick={() => { primeSound(); void (clock.paused ? resumeBox() : pauseBox()) }}>
            {clock.paused ? <><Play size={17} strokeWidth={2.2} aria-hidden />Seguir</> : <><Pause size={17} strokeWidth={2.2} aria-hidden />Pausar</>}
          </button>
        )}
        <button type="button" className="btn-primary" onClick={() => setClosing(clock.elapsed)}>Terminar</button>
      </div>
    </Layer>
  )
}

/** La caja en marcha mientras miras otra cosa de Mentax: una pastilla encima de las pestañas. */
export function BoxBar({ box, onOpen }: { box: ActiveBox; onOpen: () => void }) {
  const now = useNow(true, 500, box)
  const clock = boxClock(box, now)
  return (
    <button type="button" className={`box-bar ${clock.ended ? 'ended' : ''}`} onClick={() => { primeSound(); onOpen() }}>
      <span className="box-bar-title"><Dot color={box.color} />{box.title}</span>
      <b>{clock.ended ? (box.mode === 'hard' ? 'Tiempo' : `+${clockText(clock.over, 'down')}`) : clock.paused ? 'En pausa' : clockText(clock.left)}</b>
    </button>
  )
}

/** Lo que calculaste frente a lo que ha llevado, sin nota ni reproche. */
function compareLine(planned: number, spent: number): string {
  const diff = spent - planned
  if (Math.abs(diff) <= 2) return `Justo lo que habías calculado: ${minutesText(planned)}.`
  if (diff < 0) return `Habías calculado ${minutesText(planned)}: te han sobrado ${-diff}.`
  return `Habías calculado ${minutesText(planned)}: han sido ${diff} más. Ya lo sabes para la próxima.`
}

export interface NextUp {
  title: string
  color?: string
  start: () => void
}

/** Al cerrar una caja: cuánto ha llevado y qué toca ahora. */
export function BoxSummary({ box, boxes, next, planDone, onAgain, onClose }: { box: TimeBox; boxes: readonly TimeBox[]; next?: NextUp; planDone: boolean; onAgain: (minutes: number) => void; onClose: () => void }) {
  useBackLayer(true, onClose)
  const done = box.result === 'done'
  // Repasar o un trabajo largo no se comparan: ocupan lo que les des.
  const compares = box.source === 'task' || !!box.group
  const unit = compares ? unitOf(boxes, box) : { planned: box.minutes, spent: box.spent }
  const again = box.result === 'almost' ? 10 : Math.max(10, Math.min(30, Math.round(box.minutes / 10) * 5))
  const at = hour(new Date(box.endedAt))
  return (
    <Layer className="box-layer" bare onClose={onClose} title="Resumen">
      <div className="box-top" />
      <div className="box-close box-summary">
        {done && <span className="box-done-icon" aria-hidden><Check size={30} /></span>}
        <h1>{done ? `Hecho en ${minutesText(unit.spent)}` : box.result === 'almost' ? 'Casi lo tienes' : 'Todavía te falta un poco'}</h1>
        <p>
          {done
            ? compares
              ? compareLine(unit.planned, unit.spent)
              : 'Un rato menos que te queda.'
            : box.result === 'almost'
              ? 'Respira un momento. Con un rato corto lo dejas hecho.'
              : compares
                ? 'No pasa nada: lo habías calculado a ojo. Ahora ya sabes que lleva más.'
                : 'No pasa nada: esto se hace en varios ratos.'}
        </p>
        {done && next && (
          <div className="box-next">
            <span>Descansa 5 minutos. Después:</span>
            <b><Dot color={next.color} />{next.title}</b>
          </div>
        )}
        {done && !next && <p className="box-free">{planDone ? `Has acabado a las ${at}. El resto del día es tuyo.` : 'Una cosa menos.'}</p>}
      </div>
      <div className="box-actions stack">
        {!done && <button type="button" className="btn-primary" onClick={() => onAgain(again)}>Otros {again} minutos</button>}
        {done && next && <button type="button" className="btn-primary" onClick={next.start}>Empezar lo siguiente</button>}
        <button type="button" className={done && !next ? 'btn-primary' : 'btn-secondary'} onClick={onClose}>{done ? (next ? 'Ahora no' : 'Listo') : 'Lo dejo por ahora'}</button>
      </div>
    </Layer>
  )
}
