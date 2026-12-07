'use client'

import { useMemo, useState } from 'react'
import { HORIZONS, HORIZON_LABEL, HORIZON_RANGE, type Horizon, type Objective } from '@/lib/model'
import { currentWeekGoals, paceOf, PACE_TEXT, reviewForGoalsOf, reviewWeekFor, timeLeft } from '@/lib/plan/review'
import { isOn } from '@/lib/plan/schedule'
import { setObjectiveDone, stepObjective, toggleWeekGoal } from '@/lib/store/db'
import type { AppData } from '../data'
import { dayMonth, dayMonthOf } from '../format'
import { ObjectiveSheet } from '../objective-sheet'
import { AppHeader, Check, type Tab } from '../ui'

type SheetState = { objective?: Objective } | null

function PlanLine({ text }: { text: string }) {
  return (
    <div className="plan-line">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
      {text}
    </div>
  )
}

export function GoalsScreen({ data, notify, go, openReview }: { data: AppData; notify: (m: string) => void; go: (tab: Tab) => void; openReview: (week: string) => void }) {
  const { today, me, objectives, reviews, tasks } = data
  const [tab, setTab] = useState<Horizon>('short')
  const [sheet, setSheet] = useState<SheetState>(null)
  const weekGoals = currentWeekGoals(today, reviews)
  const weekReview = reviewForGoalsOf(today, reviews)
  const dueWeek = reviewWeekFor(today, reviews)
  const active = objectives.filter((o) => o.status === 'active')
  const done = objectives.filter((o) => o.status === 'done').sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0))
  const shown = active.filter((o) => o.horizon === tab)
  const countBy = (h: Horizon) => active.filter((o) => o.horizon === h).length
  const todayTask = useMemo(() => {
    const map = new Map<string, string>()
    for (const t of tasks) if (t.objectiveId && isOn(t, today)) map.set(t.objectiveId, t.title)
    return map
  }, [tasks, today])

  const achieve = async (o: Objective) => {
    await setObjectiveDone(o.id, true)
    notify(`Conseguido: «${o.title}». Enhorabuena.`)
  }
  const step = async (o: Objective, delta: number) => {
    await stepObjective(o.id, delta)
    if (delta > 0 && (o.current ?? 0) + delta >= (o.target ?? 1)) notify(`Conseguido: «${o.title}». Enhorabuena.`)
  }

  return (
    <div className="screen goals">
      <AppHeader name={me?.name ?? ''} onProfile={() => go('me')} />

      <div className="hero hero-row">
        <h1>Objetivos</h1>
        <button type="button" className="round-add" onClick={() => setSheet({})} aria-label="Añadir objetivo">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden><path d="M12 5v14M5 12h14" /></svg>
        </button>
      </div>

      <section className="card week-goals">
        <div className="card-head">
          <h2>Esta semana</h2>
          {weekGoals.length > 0 && <span>{weekGoals.filter((g) => g.done).length} de {weekGoals.length}</span>}
        </div>
        {weekGoals.length > 0 ? (
          <>
            <span className="card-sub">Te comprometiste el domingo</span>
            {weekGoals.map((g) => (
              <button key={g.id} type="button" className={`week-goal ${g.done ? 'done' : ''}`} aria-pressed={g.done} onClick={() => void toggleWeekGoal(weekReview!.weekStart, g.id)}>
                <span className="box">{g.done && <Check />}</span>
                {g.text}
              </button>
            ))}
          </>
        ) : dueWeek ? (
          <>
            <p className="card-text">Es momento de tu repaso: mira cómo te ha ido y elige qué cumplir la semana que viene.</p>
            <button type="button" className="btn-soft" onClick={() => openReview(dueWeek)}>Hacer el repaso de la semana</button>
          </>
        ) : (
          <p className="card-text">El domingo, en tu repaso de la semana, eliges qué quieres cumplir la siguiente. Aparecerá aquí.</p>
        )}
      </section>

      <div className="horizon-tabs" role="tablist" aria-label="Plazo">
        {HORIZONS.map((h) => (
          <button key={h} type="button" role="tab" aria-selected={tab === h} className={tab === h ? 'on' : ''} onClick={() => setTab(h)}>
            <b>{HORIZON_LABEL[h]}{countBy(h) > 0 ? ` · ${countBy(h)}` : ''}</b>
            <span>{HORIZON_RANGE[h]}</span>
          </button>
        ))}
      </div>

      {shown.length === 0 && (
        <div className="empty-card">
          <p>No tienes objetivos a {HORIZON_LABEL[tab].toLowerCase()} plazo ({HORIZON_RANGE[tab]}).</p>
          <button type="button" className="btn-soft" onClick={() => setSheet({})}>+ Añadir uno</button>
        </div>
      )}

      {shown.map((o) => {
        const plan = todayTask.get(o.id)
        if (o.kind === 'count') {
          const target = o.target ?? 1
          const current = o.current ?? 0
          const pace = paceOf(o, today)
          return (
            <article key={o.id} className="card objective">
              <button type="button" className="objective-main" onClick={() => setSheet({ objective: o })}>
                <span className="objective-kind">Con cifra</span>
                <h3>{o.title}</h3>
                <span className="objective-meta">{o.due ? `Hasta el ${dayMonth(o.due)} · ${timeLeft(o.due, today)}` : 'Sin fecha límite'}</span>
              </button>
              <div className="objective-progress">
                <div className="objective-progress-text"><b>{current} de {target}</b>{pace !== 'none' && <span className={`pace ${pace}`}>{PACE_TEXT[pace]}</span>}</div>
                <div className="bar"><i style={{ width: `${Math.round((current / target) * 100)}%` }} /></div>
              </div>
              {plan && <PlanLine text={`Hoy en tu plan: ${plan}`} />}
              <div className="objective-actions">
                <button type="button" className="btn-mini" onClick={() => void step(o, -1)} disabled={current <= 0} aria-label="Restar uno">−1</button>
                <button type="button" className="btn-soft grow" onClick={() => void step(o, 1)}>+1</button>
              </div>
            </article>
          )
        }
        return (
          <article key={o.id} className="card objective">
            <button type="button" className="objective-main" onClick={() => setSheet({ objective: o })}>
              <span className="objective-kind">Con fecha</span>
              <h3>{o.title}</h3>
              <span className="objective-meta">{o.due ? `Antes del ${dayMonth(o.due)} · ${timeLeft(o.due, today)}` : 'Sin fecha límite'}</span>
            </button>
            {plan && <PlanLine text={`Hoy en tu plan: ${plan}`} />}
            <button type="button" className="btn-soft" onClick={() => void achieve(o)}>Marcar como conseguido</button>
          </article>
        )
      })}

      {done.length > 0 && (
        <section className="achieved">
          <h2 className="section-title">Conseguidos</h2>
          {done.map((o) => (
            <button key={o.id} type="button" className="achieved-row" onClick={() => setSheet({ objective: o })}>
              <span className="achieved-badge"><Check /></span>
              <span><b>{o.title}</b><small>{o.doneAt ? `Conseguido el ${dayMonthOf(o.doneAt)}` : 'Conseguido'}</small></span>
            </button>
          ))}
        </section>
      )}

      {sheet && <ObjectiveSheet key={sheet.objective?.id ?? 'new'} objective={sheet.objective} defaultHorizon={tab} today={today} onClose={() => setSheet(null)} notify={notify} />}
    </div>
  )
}
