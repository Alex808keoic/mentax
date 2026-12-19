'use client'

import { dayKey } from '@/lib/dates'
import { useMemo, useState } from 'react'
import { Plus } from 'lucide-react'
import { HORIZONS, HORIZON_LABEL, HORIZON_RANGE, type Horizon, type Objective } from '@/lib/model'
import { currentWeekGoals, paceOf, PACE_TEXT, reviewForGoalsOf, reviewWeekFor, timeLeft } from '@/lib/plan/review'
import { isOn, weekdayIndex } from '@/lib/plan/schedule'
import { setObjectiveDone, stepObjective, toggleWeekGoal } from '@/lib/store/db'
import type { AppData } from '../data'
import { dayMonth, dayMonthOf } from '../format'
import { GoalCheckSheet, WeekGoalRow } from '../goal-check-sheet'
import { ObjectiveSheet } from '../objective-sheet'
import { VisionIdeas } from '../vision'
import { AppHeader, Check, Chevron, Ring, Section, tick, type Tab } from '../ui'

type SheetState = { objective?: Objective } | null

function dueText(o: Objective, today: string): string {
  if (!o.due) return 'Sin fecha límite'
  return `${o.kind === 'count' ? 'Hasta el' : 'Antes del'} ${dayMonth(o.due)} · ${timeLeft(o.due, today)}`
}

export function GoalsScreen({ data, notify, go, openReview }: { data: AppData; notify: (m: string) => void; go: (tab: Tab) => void; openReview: (week: string) => void }) {
  const { today, me, objectives, reviews, tasks } = data
  const [tab, setTab] = useState<Horizon>('short')
  const [sheet, setSheet] = useState<SheetState>(null)
  const [checking, setChecking] = useState<string | null>(null)
  const checked = checking ? currentWeekGoals(today, reviews).find((g) => g.id === checking) : undefined
  const weekGoals = currentWeekGoals(today, reviews)
  const weekReview = reviewForGoalsOf(today, reviews)
  const dueWeek = reviewWeekFor(today, reviews, me ? dayKey(new Date(me.createdAt)) : undefined)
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
    tick()
    await setObjectiveDone(o.id, true)
    notify(`Conseguido: «${o.title}». Enhorabuena.`)
  }
  const step = async (o: Objective) => {
    tick()
    await stepObjective(o.id, 1)
    if ((o.current ?? 0) + 1 >= (o.target ?? 1)) notify(`Conseguido: «${o.title}». Enhorabuena.`)
  }

  return (
    <div className="screen goals">
      <AppHeader />
      <div className="title-row">
        <h1 className="page-title">Objetivos</h1>
        <button type="button" className="round-btn brand" onClick={() => setSheet({})} aria-label="Añadir objetivo">
          <Plus size={22} strokeWidth={2.4} aria-hidden />
        </button>
      </div>

      <div className="desk-group desk-col">
      <Section title="Esta semana" meta={weekGoals.length > 0 ? `${weekGoals.filter((g) => g.done).length} de ${weekGoals.length}` : undefined} foot={weekGoals.length > 0 && weekReview ? (weekdayIndex(today) === 6 ? 'Es domingo: toca cada objetivo y Mentax te dice si lo has cumplido, según tus noches y tu rutina. Si no tiene datos, te lo dice.' : 'Toca un objetivo y Mentax te dice cómo lo llevas, según tus noches y tu rutina.') : undefined}>
        {weekGoals.length > 0 && weekReview ? (
          <div className="list with-lead">
            {weekGoals.map((g) => (
              <WeekGoalRow key={g.id} goal={g} today={today} onToggle={() => { if (!g.done) tick(); void toggleWeekGoal(weekReview.weekStart, g.id) }} onOpen={() => setChecking(g.id)} />
            ))}
          </div>
        ) : dueWeek ? (
          <div className="list">
            <button type="button" className="row accent" onClick={() => openReview(dueWeek)}>
              <span className="row-main">
                <span className="row-title">Hacer el repaso de la semana</span>
                <span className="row-sub">Mira cómo te ha ido y elige qué cumplir la que viene</span>
              </span>
              <Chevron />
            </button>
          </div>
        ) : (
          <div className="empty"><p>El domingo, en tu repaso, eliges qué cumplir la semana siguiente. Aparecerá aquí.</p></div>
        )}
      </Section>

      <VisionIdeas vision={me?.vision} ideas={data.goalIdeas} objectives={objectives} notify={notify} />
      </div>

      <div className="desk-group desk-col">
      <Section>
        <div className="seg tall" role="tablist" aria-label="Plazo">
          {HORIZONS.map((h) => (
            <button key={h} type="button" role="tab" aria-selected={tab === h} className={tab === h ? 'on' : ''} onClick={() => setTab(h)}>
              <span>{HORIZON_LABEL[h]}{countBy(h) > 0 ? ` · ${countBy(h)}` : ''}</span>
              <small>{HORIZON_RANGE[h]}</small>
            </button>
          ))}
        </div>

        {shown.length === 0 ? (
          <div className="empty">
            <p>Nada a {HORIZON_LABEL[tab].toLowerCase()} plazo todavía.</p>
            <button type="button" className="btn-link" onClick={() => setSheet({})}><Plus size={18} strokeWidth={2.2} aria-hidden />Añadir objetivo</button>
          </div>
        ) : (
          <div className="list">
            {shown.map((o) => {
              const plan = todayTask.get(o.id)
              const sub = (
                <span className="row-main">
                  <span className="row-title">{o.title}</span>
                  <span className="row-sub">
                    {dueText(o, today)}
                    {o.kind === 'count' && paceOf(o, today) !== 'none' && <> · <span className={`pace ${paceOf(o, today)}`}>{PACE_TEXT[paceOf(o, today)]}</span></>}
                  </span>
                  {plan && <span className="row-sub accent">Hoy: {plan}</span>}
                </span>
              )
              if (o.kind === 'count') {
                const target = o.target ?? 1
                const current = o.current ?? 0
                return (
                  <div key={o.id} className="row objective">
                    <span className="objective-progress">
                      <Ring pct={(current / target) * 100} size={40} stroke={3.5} />
                      <b>{current}/{target}</b>
                    </span>
                    <button type="button" className="objective-main" onClick={() => setSheet({ objective: o })}>{sub}</button>
                    <button type="button" className="objective-step" onClick={() => void step(o)} aria-label={`Sumar uno a «${o.title}»`}>+1</button>
                  </div>
                )
              }
              return (
                <div key={o.id} className="row objective">
                  <button type="button" className="objective-done" onClick={() => void achieve(o)} aria-label={`Marcar «${o.title}» como conseguido`}>
                    <Check size={14} color="currentColor" />
                  </button>
                  <button type="button" className="objective-main" onClick={() => setSheet({ objective: o })}>{sub}</button>
                </div>
              )
            })}
          </div>
        )}
      </Section>

      {done.length > 0 && (
        <Section title="Conseguidos" meta={String(done.length)}>
          <div className="list with-lead">
            {done.map((o) => (
              <button key={o.id} type="button" className="row" onClick={() => setSheet({ objective: o })}>
                <span className="achieved-badge"><Check /></span>
                <span className="row-main">
                  <span className="row-title">{o.title}</span>
                  <span className="row-sub">{o.doneAt ? `El ${dayMonthOf(o.doneAt)}` : 'Conseguido'}</span>
                </span>
              </button>
            ))}
          </div>
        </Section>
      )}

      </div>

      {checked && weekReview && <GoalCheckSheet key={checked.id} reviewWeek={weekReview.weekStart} goal={checked} today={today} onClose={() => setChecking(null)} notify={notify} />}
      {sheet && <ObjectiveSheet key={sheet.objective?.id ?? 'new'} objective={sheet.objective ? objectives.find((o) => o.id === sheet.objective!.id) ?? sheet.objective : undefined} defaultHorizon={tab} today={today} onClose={() => setSheet(null)} notify={notify} />}
    </div>
  )
}
