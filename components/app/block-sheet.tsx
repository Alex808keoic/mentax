'use client'

import { useState, type CSSProperties } from 'react'
import { Check as CheckIcon, Play, X } from 'lucide-react'
import type { BoxTarget, BusySlot } from '@/lib/model'
import { LAST_MINUTE, type GridBlock } from '@/lib/plan/day-grid'
import { toClock, toMinutes, type Candidate, type PlanRow, type SlotScope } from '@/lib/plan/dayplan'
import { DAY_NAME, NO_DAYS, weekdayIndex } from '@/lib/plan/schedule'
import { SUBJECT_COLORS, subjectsOf, type StudyState } from '@/lib/plan/study'
import { minutesText } from '@/lib/plan/timebox'
import { addBusy, newId, placeInPlan, removeBusy, removeFromPlan, updateBusy } from '@/lib/store/db'
import { useBackLayer } from '@/lib/navigation/use-back'
import type { Range } from './day-grid'
import { longDate } from './format'
import { Sheet } from './ui'

const DAY_LETTERS = ['L', 'M', 'X', 'J', 'V', 'S', 'D']
/** El turquesa de la paleta: el color de lo que no es de ninguna asignatura. */
const PLAIN = SUBJECT_COLORS[4]
/** Los deberes y tareas pendientes que se ofrecen al crear; el resto está debajo del calendario. */
const OFFERED = 4

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** «Estudiar Mates» sale del color de Mates. */
function colorFor(title: string, study: StudyState | null): string {
  const words = ` ${plain(title)} `
  return subjectsOf(study).find((s) => new RegExp(`[^\\p{L}]${plain(s.name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^\\p{L}]`, 'u').test(words))?.color ?? PLAIN
}

/** De qué hora a qué hora. Al cambiar el principio, dura lo mismo. */
function Times({ from, to, onChange }: Range & { onChange: (r: Range) => void }) {
  const wrong = to <= from
  const setFrom = (v: string) => {
    if (!v) return
    const next = toMinutes(v)
    onChange({ from: next, to: wrong ? to : Math.min(LAST_MINUTE, next + to - from) })
  }
  return (
    <div className="field">
      <div className="plan-window">
        <label><span>Desde</span><input type="time" value={toClock(from)} onChange={(e) => setFrom(e.target.value)} /></label>
        <label><span>Hasta</span><input type="time" value={toClock(Math.min(LAST_MINUTE, to))} onChange={(e) => e.target.value && onChange({ from, to: toMinutes(e.target.value) })} /></label>
      </div>
      {wrong ? <p className="form-error">Tiene que acabar después de empezar.</p> : <span className="field-hint">{minutesText(to - from)}</span>}
    </div>
  )
}

/** Poner algo en el calendario: qué es, de qué hora a qué hora, su color y si se repite. */
export function NewBlockSheet({ range, date, today, pending, study, student, until, onClose, onSaved, notify }: {
  range: Range
  date: string
  today: string
  /** Lo que queda por hacer y aún no tiene hora (solo hoy). */
  pending: readonly Candidate[]
  study: StudyState | null
  student: boolean
  /** Tu hora de acabar, si aún no hay plan. */
  until: number
  onClose: () => void
  onSaved: (key: string) => void
  notify: (m: string) => void
}) {
  const [title, setTitle] = useState('')
  const [pick, setPick] = useState<Candidate | null>(null)
  const [time, setTime] = useState(range)
  const [color, setColor] = useState<string | null>(null)
  const [days, setDays] = useState<boolean[] | null>(null)
  const [busy, setBusy] = useState(false)
  useBackLayer(true, onClose)
  const ready = !!title.trim() && time.to > time.from && (!days || days.some(Boolean)) && !busy

  const choose = (c: Candidate) => {
    setPick(c)
    setTitle(c.target.title)
    setDays(null)
  }

  const save = async () => {
    if (!ready) return
    setBusy(true)
    try {
      if (pick) {
        const id = newId()
        await placeInPlan([{ id, source: pick.target.source, refId: pick.target.refId, minutes: time.to - time.from, start: time.from }], date, until)
        onSaved(`plan:${id}`)
      } else {
        const id = await addBusy({ title, ...time, color: color ?? colorFor(title, study), days: days ?? [...NO_DAYS], ...(days ? {} : { once: date }) }, today)
        onSaved(`slot:${id}`)
      }
      if (days && !days[weekdayIndex(date)]) notify('Guardado. Este día no toca: lo verás en los que has elegido.')
    } catch {
      notify('No se ha podido guardar')
      setBusy(false)
    }
  }

  return (
    <Sheet label="Poner algo en el calendario" onClose={onClose}>
      <div className="sheet-head">
        <div>
          <h2>¿Qué vas a hacer?</h2>
          <p>{date === today ? 'Hoy' : longDate(date)}</p>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar"><X size={22} strokeWidth={2} /></button>
      </div>

      <div className="field">
        <input
          value={title}
          onChange={(e) => {
            setTitle(e.target.value)
            setPick(null)
          }}
          onKeyDown={(e) => e.key === 'Enter' && void save()}
          placeholder={student ? 'Estudiar, baloncesto, cena…' : 'Trabajar, gimnasio, cena…'}
          maxLength={40}
          aria-label="Qué vas a hacer"
        />
        <div className="chips cal-ideas">
          {pending.slice(0, OFFERED).map((c) => (
            <button key={c.key} type="button" className={`subj-chip ${pick?.key === c.key ? 'on' : ''}`} style={{ '--c': c.target.color ?? 'var(--brand)' } as CSSProperties} aria-pressed={pick?.key === c.key} onClick={() => choose(c)}>
              <span className="subj-dot" aria-hidden /><span>{c.target.title}</span>
            </button>
          ))}
          {[student ? 'Estudiar' : 'Trabajar', 'Leer', 'Entrenar', 'Descansar'].map((t) => (
            <button key={t} type="button" className={`chip ${!pick && title === t ? 'on' : ''}`} aria-pressed={!pick && title === t} onClick={() => { setPick(null); setTitle(t) }}>{t}</button>
          ))}
        </div>
      </div>

      <Times {...time} onChange={setTime} />

      {!pick && <Colors value={color ?? colorFor(title, study)} onChange={setColor} />}
      {!pick && <Repeats date={date} today={today} days={days} onChange={setDays} />}

      <button type="button" className="btn-primary" onClick={() => void save()} disabled={!ready}>Poner en el calendario</button>
    </Sheet>
  )
}

function Colors({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div className="field">
      <span>Color</span>
      <div className="subj-colors" role="radiogroup" aria-label="Color">
        {SUBJECT_COLORS.map((c, i) => (
          <button key={c} type="button" role="radio" aria-checked={value === c} aria-label={`Color ${i + 1}`} className={value === c ? 'on' : ''} style={{ background: c }} onClick={() => onChange(c)}>
            {value === c && <CheckIcon size={14} strokeWidth={3} color="#fff" aria-hidden />}
          </button>
        ))}
      </div>
    </div>
  )
}

function Repeats({ date, today, days, onChange }: { date: string; today: string; days: boolean[] | null; onChange: (d: boolean[] | null) => void }) {
  return (
    <div className="field">
      <span>¿Qué días?</span>
      <div className="seg" role="radiogroup" aria-label="Qué días">
        <button type="button" role="radio" className={days ? '' : 'on'} aria-checked={!days} onClick={() => onChange(null)}>{date === today ? 'Solo hoy' : 'Solo este día'}</button>
        <button type="button" role="radio" className={days ? 'on' : ''} aria-checked={!!days} onClick={() => onChange(days ?? DAY_LETTERS.map((_, i) => i === weekdayIndex(date)))}>Cada semana</button>
      </div>
      {days && (
        <div className="week-days">
          {DAY_LETTERS.map((d, i) => (
            <button key={d} type="button" className={`day-btn ${days[i] ? 'on' : ''}`} aria-pressed={days[i]} aria-label={DAY_NAME[i]} onClick={() => onChange(days.map((x, j) => (j === i ? !x : x)))}>{d}</button>
          ))}
        </div>
      )}
    </div>
  )
}

/** Cambiar o quitar algo que has puesto tú. De lo que se repite, solo ese día o siempre. */
export function SlotSheet({ slot, date, today, onClose, onSaved, notify }: { slot: BusySlot; date: string; today: string; onClose: () => void; onSaved: (key: string) => void; notify: (m: string) => void }) {
  const repeats = !slot.once
  const [title, setTitle] = useState(slot.title)
  const [time, setTime] = useState<Range>({ from: slot.from, to: slot.to })
  const [color, setColor] = useState(slot.color ?? PLAIN)
  const [days, setDays] = useState<boolean[] | null>(repeats ? [...slot.days] : null)
  const [scope, setScope] = useState<SlotScope>('day')
  const [busy, setBusy] = useState(false)
  useBackLayer(true, onClose)
  const ready = !!title.trim() && time.to > time.from && (!days || days.some(Boolean)) && !busy
  const onlyDay = repeats && scope === 'day'

  const run = async (work: () => Promise<void>) => {
    setBusy(true)
    try {
      await work()
      onClose()
    } catch {
      notify('No se ha podido guardar')
      setBusy(false)
    }
  }
  const save = () =>
    run(async () => {
      const when = onlyDay ? {} : days ? { days, once: undefined } : { days: [...NO_DAYS], once: date }
      const id = await updateBusy(slot.id, { title, ...time, color, ...when }, date, onlyDay ? 'day' : 'all')
      onSaved(`slot:${id}`)
    })
  const remove = () =>
    run(async () => {
      await removeBusy(slot.id, date, onlyDay ? 'day' : 'all')
      notify(onlyDay ? `«${slot.title}» quitado solo este día.` : `«${slot.title}» quitado.`)
    })

  return (
    <Sheet label="Cambiar" onClose={onClose}>
      <div className="sheet-head">
        <div>
          <h2>{slot.title}</h2>
          <p>{date === today ? 'Hoy' : longDate(date)}</p>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar"><X size={22} strokeWidth={2} /></button>
      </div>

      {repeats && (
        <div className="field">
          <span>Se repite cada semana. ¿Qué cambias?</span>
          <div className="seg" role="radiogroup" aria-label="Qué cambias">
            <button type="button" role="radio" className={scope === 'day' ? 'on' : ''} aria-checked={scope === 'day'} onClick={() => setScope('day')}>{date === today ? 'Solo hoy' : 'Solo este día'}</button>
            <button type="button" role="radio" className={scope === 'all' ? 'on' : ''} aria-checked={scope === 'all'} onClick={() => setScope('all')}>Todas las semanas</button>
          </div>
        </div>
      )}

      <label className="field">
        <span>Nombre</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={40} />
      </label>
      <Times {...time} onChange={setTime} />
      <Colors value={color} onChange={setColor} />
      {!onlyDay && <Repeats date={date} today={today} days={days} onChange={setDays} />}

      <button type="button" className="btn-primary" onClick={() => void save()} disabled={!ready}>Guardar</button>
      <button type="button" className="btn-danger" onClick={() => void remove()} disabled={busy}>{onlyDay ? (date === today ? 'Quitar solo hoy' : 'Quitar solo este día') : 'Quitar'}</button>
    </Sheet>
  )
}

/** Una tarea o unos deberes con hora: cambiarla, empezar con reloj o quitarle la hora. */
export function PlanItemSheet({ row, block, date, onClose, onStart, notify }: { row: PlanRow; block: GridBlock; date: string; onClose: () => void; onStart: (target: BoxTarget) => void; notify: (m: string) => void }) {
  const [time, setTime] = useState<Range>({ from: block.from, to: block.to })
  const [busy, setBusy] = useState(false)
  useBackLayer(true, onClose)
  const { id, source, refId } = row
  const run = async (work: () => Promise<void>) => {
    setBusy(true)
    try {
      await work()
      onClose()
    } catch {
      notify('No se ha podido guardar')
      setBusy(false)
    }
  }
  return (
    <Sheet label={row.target.title} onClose={onClose}>
      <div className="sheet-head">
        <div>
          <h2>{row.target.color && <span className="subj-dot" style={{ '--c': row.target.color } as CSSProperties} aria-hidden />}{row.target.title}</h2>
          <p>{row.done ? 'Hecho' : source === 'study' ? 'De clase' : 'De tus tareas de hoy'}</p>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar"><X size={22} strokeWidth={2} /></button>
      </div>
      <Times {...time} onChange={setTime} />
      <button type="button" className="btn-primary" onClick={() => void run(() => placeInPlan([{ id, source, refId, minutes: time.to - time.from, start: time.from }], date, time.to))} disabled={busy || time.to <= time.from}>Guardar</button>
      {!row.done && <button type="button" className="btn-secondary" onClick={() => onStart(row.target)}><Play size={15} strokeWidth={2.4} fill="currentColor" aria-hidden />Empezar ahora con reloj</button>}
      <button
        type="button"
        className="btn-danger"
        disabled={busy}
        onClick={() =>
          void run(async () => {
            await removeFromPlan(id, date)
            notify('Quitado del calendario. Sigue en tus cosas de hoy.')
          })
        }
      >
        Quitar del calendario
      </button>
    </Sheet>
  )
}
