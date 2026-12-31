'use client'

import { useMemo, useState, type CSSProperties } from 'react'
import { Minus, Plus, X } from 'lucide-react'
import type { BoxTarget, BusySlot, DayPlan } from '@/lib/model'
import { breakAfter, busyOn, defaultWindow, endOf, lateBy, layout, nowMinutes, PLAN_MAX, PLAN_PICKED, planCandidates, planRows, replan, toClock, toMinutes, type Candidate, type PlanRow } from '@/lib/plan/dayplan'
import { DAY_NAME, weekdayIndex } from '@/lib/plan/schedule'
import { minutesText, stepMinutes } from '@/lib/plan/timebox'
import { addBusy, clearDayPlan, newId, removeBusy, saveDayPlan } from '@/lib/store/db'
import { useBackLayer } from '@/lib/navigation/use-back'
import type { AppData } from './data'
import { PlayButton } from './box-sheet'
import { useNow } from './box-alarm'
import { Check, Chevron, Layer, Section } from './ui'

const Dot = ({ color }: { color?: string }) => (color ? <span className="subj-dot" style={{ '--c': color } as CSSProperties} aria-hidden /> : null)
/** «tu tarde», «tu mañana»: según la hora a la que empieza. */
const dayPart = (from: number) => (from < 13 * 60 ? 'tu día' : 'tu tarde')

/** En Hoy, si aún no hay plan y quedan cosas: la entrada para organizarse. Si ya no queda tarde, nada. */
export function PlanEntry({ data, onOpen }: { data: AppData; onOpen: () => void }) {
  const now = nowMinutes(new Date(useNow(true, 60_000)))
  const count = useMemo(() => planCandidates(data).length, [data])
  if (data.plan || data.activeBox || count < 2 || !data.me || !defaultWindow(now, data.me.sleep)) return null
  return (
    <div className="list">
      <button type="button" className="row accent" onClick={onOpen}>
        <span className="row-main">
          <span className="row-title">Organizar {dayPart(now)}</span>
          <span className="row-sub">Te digo cuándo hacer cada cosa y a qué hora acabas</span>
        </span>
        <Chevron />
      </button>
    </div>
  )
}

/** El plan en Hoy: cada cosa con su hora, lo que tienes en medio y a qué hora acabas. */
export function PlanSection({ data, onStart, onEdit, notify }: { data: AppData; onStart: (target: BoxTarget) => void; onEdit: () => void; notify: (m: string) => void }) {
  const now = nowMinutes(new Date(useNow(true, 30_000)))
  const { plan } = data
  if (!plan) return null
  const rows = planRows(plan, data)
  if (!rows.length) return null
  const left = rows.filter((r) => !r.done)
  const busy = busyOn(data.busy, data.today).filter((b) => b.to > plan.from && b.from < plan.to)
  const late = data.activeBox ? 0 : lateBy(rows, now)
  const end = endOf(left)
  const lines = [...rows.map((r) => ({ at: r.start, row: r, slot: null })), ...busy.map((b) => ({ at: b.from, row: null, slot: b }))].sort((a, b) => a.at - b.at)

  const move = async () => {
    const result = replan(plan, rows, now, busy)
    if (result.out.length === left.length) {
      notify('Hoy ya no cabe nada más antes de tu hora. Cambia el plan o déjalo para mañana.')
      return
    }
    await saveDayPlan(result.plan)
    notify(result.out.length ? `Recolocado. No cabe «${result.out[0].target.title}»${result.out.length > 1 ? ` y ${result.out.length - 1} más` : ''}: lo quito del plan.` : 'Recolocado desde ahora.')
  }

  return (
    <Section
      title={<>Plan de {dayPart(plan.from)}</>}
      meta={<button type="button" className="btn-link small plan-edit" onClick={onEdit}>Cambiar</button>}
      label="El plan de hoy"
      foot={left.length === 0 ? 'Plan hecho. El resto del día es tuyo.' : end !== null ? `Acabas a las ${toClock(end)}.` : undefined}
    >
      <div className="list plan-list">
        {late > 0 && (
          <div className="row plan-late">
            <span className="row-main"><span className="row-title">Vas {minutesText(late)} tarde</span></span>
            <button type="button" className="study-studied" onClick={() => void move()}>Recolocar</button>
          </div>
        )}
        {lines.map(({ at, row, slot }) =>
          row ? (
            <div key={row.id} className={`row plan-row ${row.done ? 'is-done' : ''}`}>
              <span className="plan-time">{toClock(at)}</span>
              <span className="row-main">
                <span className="row-title"><Dot color={row.target.color} />{row.target.title}</span>
                <span className="row-sub">{minutesText(row.minutes)}</span>
              </span>
              {row.done ? <span className="plan-check" aria-label="Hecho"><Check size={13} /></span> : <PlayButton title={row.target.title} onClick={() => onStart(row.target)} />}
            </div>
          ) : (
            <div key={slot!.id} className="row plan-row plan-busy">
              <span className="plan-time">{toClock(at)}</span>
              <span className="row-main"><span className="row-title">{slot!.title}</span><span className="row-sub">Hasta las {toClock(slot!.to)}</span></span>
            </div>
          ),
        )}
      </div>
    </Section>
  )
}

/** Apuntar algo que ya tienes a una hora. Si se repite, no hay que volver a decirlo. */
function BusyForm({ today, onDone }: { today: string; onDone: () => void }) {
  const [title, setTitle] = useState('')
  const [from, setFrom] = useState('18:00')
  const [to, setTo] = useState('19:00')
  const [weekly, setWeekly] = useState(false)
  const day = weekdayIndex(today)
  const wrong = toMinutes(to) <= toMinutes(from)
  const save = async () => {
    if (!title.trim() || wrong) return
    await addBusy({ title, from: toMinutes(from), to: toMinutes(to), days: Array.from({ length: 7 }, (_, i) => weekly && i === day), ...(weekly ? {} : { once: today }) }, today)
    onDone()
  }
  return (
    <div className="subj-editor busy-form">
      <div className="subj-editor-name">
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Qué tienes: baloncesto, inglés…" maxLength={40} aria-label="Qué tienes" autoFocus />
      </div>
      <div className="plan-window">
        <label><span>Desde</span><input type="time" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} /></label>
        <label><span>Hasta</span><input type="time" value={to} onChange={(e) => e.target.value && setTo(e.target.value)} /></label>
      </div>
      <div className="seg" role="radiogroup" aria-label="Cuándo">
        <button type="button" role="radio" className={weekly ? '' : 'on'} aria-checked={!weekly} onClick={() => setWeekly(false)}>Solo hoy</button>
        <button type="button" role="radio" className={weekly ? 'on' : ''} aria-checked={weekly} onClick={() => setWeekly(true)}>Cada {DAY_NAME[day]}</button>
      </div>
      {wrong && <span className="field-hint">Tiene que acabar después de empezar.</span>}
      <div className="subj-editor-actions">
        <button type="button" className="btn-secondary" onClick={() => void save()} disabled={!title.trim() || wrong}>Añadir</button>
        <button type="button" className="btn-link" onClick={onDone}>Cancelar</button>
      </div>
    </div>
  )
}

/** Lo del plan que ya hay (lo que queda) o, si no lo hay, lo más urgente. */
function firstPicks(all: readonly Candidate[], rows: readonly PlanRow[]): Record<string, number> {
  const picks: Record<string, number> = {}
  if (rows.length) {
    for (const r of rows.filter((x) => !x.done)) {
      const c = all.find((x) => x.target.source === r.source && x.target.refId === r.refId && !(x.key in picks))
      if (c) picks[c.key] = r.minutes
    }
    return picks
  }
  for (const c of all.filter((x) => x.rank < 10).slice(0, PLAN_PICKED)) picks[c.key] = c.minutes
  return picks
}

/** Organizar la tarde: horas, lo que tienes en medio, qué quieres hacer y cómo queda. */
export function PlanSheet({ data, onClose, notify }: { data: AppData; onClose: () => void; notify: (m: string) => void }) {
  const { today, me, plan } = data
  useBackLayer(true, onClose)
  const [openedAt] = useState(() => nowMinutes())
  const [free] = useState(() => defaultWindow(openedAt, me?.sleep ?? '23:30') ?? { from: openedAt, to: Math.min(openedAt + 60, 1435) })
  const rows = useMemo(() => (plan ? planRows(plan, data) : []), [plan, data])
  const all = useMemo(() => planCandidates(data), [data])
  const [from, setFrom] = useState(toClock(free.from))
  const [to, setTo] = useState(toClock(plan && plan.to > free.from ? plan.to : free.to))
  const [picks, setPicks] = useState<Record<string, number>>(() => firstPicks(all, rows))
  const [adding, setAdding] = useState(false)
  const busy = busyOn(data.busy, today)

  const chosen = all.filter((c) => c.key in picks).map((c) => ({ ...c, minutes: picks[c.key] }))
  const wrong = toMinutes(to) <= toMinutes(from)
  const { placed, out } = layout(chosen, toMinutes(from), toMinutes(to), busy)
  const end = endOf(placed)
  const lines = [...placed.map((p) => ({ at: p.start, end: p.start + p.minutes, title: p.target.title, color: p.target.color, busy: false })), ...busy.filter((b) => b.to > toMinutes(from) && b.from < toMinutes(to)).map((b) => ({ at: b.from, end: b.to, title: b.title, color: undefined, busy: true }))].sort((a, b) => a.at - b.at)

  const toggle = (c: Candidate) =>
    setPicks((p) => {
      if (c.key in p) {
        const { [c.key]: _, ...rest } = p
        void _
        return rest
      }
      if (Object.keys(p).length >= PLAN_MAX) return p
      return { ...p, [c.key]: c.minutes }
    })

  const save = async () => {
    const kept = plan ? plan.items.filter((i) => rows.find((r) => r.id === i.id)?.done) : []
    const next: DayPlan = {
      date: today,
      from: kept.length && plan ? plan.from : toMinutes(from),
      to: toMinutes(to),
      items: [...kept, ...placed.map((p) => ({ id: newId(), source: p.target.source, refId: p.target.refId, minutes: p.minutes, start: p.start }))],
      createdAt: Date.now(),
    }
    await saveDayPlan(next)
    notify(end !== null ? `Listo. Acabas a las ${toClock(end)}.` : 'Listo.')
    onClose()
  }

  const drop = async () => {
    await clearDayPlan()
    notify('Plan quitado. Tus tareas siguen en Hoy.')
    onClose()
  }

  return (
    <Layer
      title={`Organizar ${dayPart(toMinutes(from))}`}
      onClose={onClose}
      className="plan-layer"
      foot={
        <>
          <button type="button" className="btn-primary" onClick={() => void save()} disabled={wrong || placed.length === 0}>{end !== null && !wrong ? `Usar este plan · acabas a las ${toClock(end)}` : 'Usar este plan'}</button>
          {plan && <button type="button" className="btn-link plan-drop" onClick={() => void drop()}>Quitar el plan</button>}
        </>
      }
    >
      <Section title="¿Cuándo puedes?">
        <div className="plan-window card-window">
          <label><span>Desde</span><input type="time" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} /></label>
          <label><span>Hasta</span><input type="time" value={to} onChange={(e) => e.target.value && setTo(e.target.value)} /></label>
        </div>
        {wrong && <p className="form-error">Tiene que acabar después de empezar.</p>}
      </Section>

      <Section title="¿Tienes algo en medio?" foot={busy.length || adding ? undefined : 'Baloncesto, inglés, la cena… Si se repite cada semana, solo lo dices una vez.'}>
        {busy.length > 0 && (
          <div className="list">
            {busy.map((b: BusySlot) => (
              <div key={b.id} className="row">
                <span className="row-main"><span className="row-title">{b.title}</span><span className="row-sub">{toClock(b.from)}–{toClock(b.to)}{b.once ? '' : ` · cada ${DAY_NAME[weekdayIndex(today)]}`}</span></span>
                <button type="button" className="remove-btn" onClick={() => void removeBusy(b.id)} aria-label={`Quitar «${b.title}»`}><X size={18} strokeWidth={2} aria-hidden /></button>
              </div>
            ))}
          </div>
        )}
        {adding ? <BusyForm today={today} onDone={() => setAdding(false)} /> : <button type="button" className="btn-link plan-add" onClick={() => setAdding(true)}><Plus size={17} strokeWidth={2.2} aria-hidden />Añadir</button>}
      </Section>

      <Section title="¿Qué quieres hacer?" foot={chosen.length > PLAN_PICKED ? 'Con más de 3 es fácil que no salga todo. Mejor pocas y acabadas.' : undefined}>
        {all.length === 0 ? (
          <div className="empty"><p>No te queda nada pendiente. Apunta deberes o añade una tarea en Hoy.</p></div>
        ) : (
          <div className="list with-lead">
            {all.map((c) => {
              const on = c.key in picks
              return (
                <div key={c.key} className="row task plan-pick">
                  <button type="button" className="task-check" aria-pressed={on} aria-label={on ? `Quitar «${c.target.title}» del plan` : `Poner «${c.target.title}» en el plan`} onClick={() => toggle(c)}>
                    <span className={`box ${on ? 'on' : ''}`}>{on && <Check />}</span>
                  </button>
                  <button type="button" className="task-body" onClick={() => toggle(c)} tabIndex={-1}>
                    <span className="row-main"><span className="row-title"><Dot color={c.target.color} />{c.target.title}</span><span className="row-sub">{c.why}</span></span>
                  </button>
                  {on && (
                    <div className="plan-minutes">
                      <button type="button" onClick={() => setPicks((p) => ({ ...p, [c.key]: stepMinutes(p[c.key], -1) }))} aria-label={`5 minutos menos para «${c.target.title}»`}><Minus size={16} strokeWidth={2.4} /></button>
                      <b>{picks[c.key]}<small>min</small></b>
                      <button type="button" onClick={() => setPicks((p) => ({ ...p, [c.key]: stepMinutes(p[c.key], 1) }))} aria-label={`5 minutos más para «${c.target.title}»`}><Plus size={16} strokeWidth={2.4} /></button>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </Section>

      {!wrong && lines.length > 0 && chosen.length > 0 && (
        <Section title="Así queda" foot={placed.length > 1 ? `Con descansos de ${placed.some((p) => breakAfter(p.minutes) === 10) ? '5 o 10' : '5'} minutos entre una y otra.` : undefined}>
          <div className="list plan-list">
            {lines.map((l, i) => (
              <div key={i} className={`row plan-row ${l.busy ? 'plan-busy' : ''}`}>
                <span className="plan-time">{toClock(l.at)}</span>
                <span className="row-main"><span className="row-title"><Dot color={l.color} />{l.title}</span></span>
                <span className="row-trail num">{minutesText(l.end - l.at)}</span>
              </div>
            ))}
          </div>
          {out.length > 0 && <p className="form-error">No cabe: {out.map((o) => o.target.title).join(', ')}. Dale menos minutos o más tarde.</p>}
        </Section>
      )}
    </Layer>
  )
}
