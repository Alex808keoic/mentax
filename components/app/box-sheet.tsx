'use client'

import { useState, type CSSProperties } from 'react'
import { Minus, Play, Plus, X } from 'lucide-react'
import type { BoxMode, BoxTarget, TimeBox } from '@/lib/model'
import { BOX_MINUTES, MAX_BOX, minutesText, rhythmOf, stepMinutes, suggestMinutes } from '@/lib/plan/timebox'
import { startBox } from '@/lib/store/db'
import { useBackLayer } from '@/lib/navigation/use-back'
import { primeSound } from './box-alarm'
import { Sheet, tick } from './ui'

/** El botón «Empezar» de una fila: abre la hoja para poner el tiempo. */
export function PlayButton({ title, onClick }: { title: string; onClick: () => void }) {
  return (
    <button type="button" className="task-play" onClick={onClick} aria-label={`Empezar «${title}» con tiempo`}>
      <span><Play size={14} strokeWidth={2.4} fill="currentColor" aria-hidden /></span>
    </button>
  )
}

/** Los minutos: de un toque o de 5 en 5. */
export function MinutesPicker({ value, onChange, options = BOX_MINUTES }: { value: number; onChange: (n: number) => void; options?: readonly number[] }) {
  return (
    <>
      <div className="screen-stepper box-stepper">
        <button type="button" onClick={() => onChange(stepMinutes(value, -1))} disabled={value <= 5} aria-label="5 minutos menos"><Minus size={22} strokeWidth={2.2} /></button>
        <div><b key={value} aria-live="polite">{minutesText(value)}</b></div>
        <button type="button" onClick={() => onChange(stepMinutes(value, 1))} disabled={value >= MAX_BOX} aria-label="5 minutos más"><Plus size={22} strokeWidth={2.2} /></button>
      </div>
      <div className="chips box-chips">
        {options.map((m) => (
          <button key={m} type="button" className={`chip ${value === m ? 'on' : ''}`} aria-pressed={value === m} onClick={() => onChange(m)}>{m} min</button>
        ))}
      </div>
    </>
  )
}

const GOAL_HINT = { study: 'Por ejemplo: ejercicios 3 a 5', task: 'Por ejemplo: solo el escritorio' }

/** Antes de empezar: qué vas a dejar hecho, cuánto tiempo y qué pasa cuando se acaba. */
export function BoxSheet({ target, boxes, onClose, onStarted }: { target: BoxTarget; boxes: readonly TimeBox[]; onClose: () => void; onStarted: () => void }) {
  const [goal, setGoal] = useState('')
  const [minutes, setMinutes] = useState(() => suggestMinutes(target, boxes))
  const [mode, setMode] = useState<BoxMode>('soft')
  const [busy, setBusy] = useState(false)
  useBackLayer(true, onClose)
  const rhythm = target.minutes ? undefined : rhythmOf(boxes, target.group)

  const start = async () => {
    if (busy) return
    setBusy(true)
    primeSound()
    tick()
    await startBox(target, { minutes, mode, goal })
    onStarted()
  }

  return (
    <Sheet label="Empezar con tiempo" onClose={onClose}>
      <div className="sheet-head">
        <div>
          <h2>{target.color && <span className="subj-dot" style={{ '--c': target.color } as CSSProperties} aria-hidden />}{target.title}</h2>
          <p>Solo esto hasta que se acabe el tiempo.</p>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar"><X size={22} strokeWidth={2} /></button>
      </div>

      <div className="field">
        <span>¿Cuánto tiempo le das?</span>
        <MinutesPicker value={minutes} onChange={setMinutes} />
        {rhythm && <span className="field-hint">Las últimas veces, {rhythm.name} te ha llevado unos {minutesText(rhythm.usual)}.</span>}
      </div>

      <label className="field">
        <span>¿Qué quieres dejar hecho? <em>(si quieres)</em></span>
        <input value={goal} onChange={(e) => setGoal(e.target.value)} placeholder={GOAL_HINT[target.source]} maxLength={120} />
      </label>

      <div className="field">
        <span>Cuando se acabe</span>
        <div className="seg" role="radiogroup" aria-label="Cuando se acabe el tiempo">
          <button type="button" role="radio" className={mode === 'soft' ? 'on' : ''} aria-checked={mode === 'soft'} onClick={() => setMode('soft')}>Avísame</button>
          <button type="button" role="radio" className={mode === 'hard' ? 'on' : ''} aria-checked={mode === 'hard'} onClick={() => setMode('hard')}>Para del todo</button>
        </div>
        <span className="field-hint">{mode === 'soft' ? 'Te aviso y vas cerrando. Puedes añadir 5 minutos.' : 'Paras aunque no hayas acabado. Va bien para lo que se alarga solo.'}</span>
      </div>

      <button type="button" className="btn-primary" onClick={() => void start()} disabled={busy}><Play size={16} strokeWidth={2.4} fill="currentColor" aria-hidden />Empezar {minutesText(minutes)}</button>
    </Sheet>
  )
}
