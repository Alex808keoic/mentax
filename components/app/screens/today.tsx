'use client'

import { useEffect, useMemo, useState } from 'react'
import { MOMENTS, MOMENT_LABEL, type Moment, type Task } from '@/lib/model'
import { completionId, dayProgress, daysText, streak, tasksOn } from '@/lib/plan/schedule'
import { currentWeekGoals, reviewForGoalsOf, reviewWeekFor } from '@/lib/plan/review'
import { ensureCookie } from '@/lib/ai/client'
import { openCookie, toggleDone, toggleWeekGoal } from '@/lib/store/db'
import type { AppData } from '../data'
import { FortuneCookie } from '../cookie'
import { TaskSheet } from '../task-sheet'
import { AppHeader, Check, Flame, Ring, Tag, type Tab, type TagKind } from '../ui'

const TAG_OF: Record<Task['origin'], TagKind> = { mine: 'mine', mentax: 'mentax', goal: 'goal' }

/** «Domingo, 6 de diciembre» */
function shortDate(date: string): string {
  const text = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${date}T12:00:00`))
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function metaOf(task: Task): string {
  if (task.origin !== 'mine') return task.note ?? ''
  return task.desc || (task.once ? 'Solo hoy' : daysText(task.days))
}

/** La frase bajo el saludo, según cómo va el día (como «Hoy, sin forzar.» en Axthletics). */
function leadLine(pct: number, done: number, total: number): { bold: string; rest: string } {
  const hour = new Date().getHours()
  if (total > 0 && done >= total) return { bold: 'Día completo.', rest: 'Lo has hecho todo. Disfruta del resto del día.' }
  if (pct >= 50) return { bold: 'Vas muy bien.', rest: `Llevas ${done} de ${total}: ya cuenta para tu racha.` }
  if (done > 0) return { bold: 'Ya estás en marcha.', rest: `Llevas ${done} de ${total}. Con la mitad, el día cuenta para tu racha.` }
  if (hour >= 21 || hour < 6) return { bold: 'Aún estás a tiempo.', rest: 'Haz algo pequeño y escribe tu reflexión.' }
  return { bold: 'Hoy, paso a paso.', rest: 'Empieza por lo fácil y deja que te arrastre.' }
}

type SheetState ={ task?: Task; moment?: Moment } | null

export function Today({ data, notify, go, openReview }: { data: AppData; notify: (m: string) => void; go: (tab: Tab) => void; openReview: (week: string) => void }) {
  const { today, me, tasks, completions, days, nights, cookie, reviews } = data
  const [sheet, setSheet] = useState<SheetState>(null)

  // La frase de hoy, lista antes de abrir la galleta: hecha por Mentax con conexión; si no, del banco local.
  useEffect(() => {
    if (!cookie) void ensureCookie(today)
  }, [cookie, today])

  const dueWeek = reviewWeekFor(today, reviews)
  const weekGoals = currentWeekGoals(today, reviews)
  const weekReview = reviewForGoalsOf(today, reviews)

  const nightWritten = !!nights.find((n) => n.date === today)?.text.trim()
  const list = useMemo(() => tasksOn(tasks, today), [tasks, today])
  const doneIds = useMemo(() => new Set(completions.filter((c) => c.date === today).map((c) => c.taskId)), [completions, today])
  const progress = dayProgress(tasks, completions, today, { total: 1, done: nightWritten ? 1 : 0 })
  const run = streak(days, today)
  const pct = progress.pct ?? 0
  const lead = leadLine(pct, progress.done, progress.total)

  return (
    <div className="screen today">
      <AppHeader name={me?.name ?? ''} onProfile={() => go('me')} />

      <div className="hero">
        <p className="hero-date">{shortDate(today)}</p>
        <h1>Hola{me?.name ? `, ${me.name}` : ''}</h1>
        <p className="hero-line"><b>{lead.bold}</b> {lead.rest}</p>
      </div>

      <FortuneCookie phrase={cookie?.phrase ?? null} opened={!!cookie?.openedAt} onOpen={() => void openCookie(today)} />

      {dueWeek && (
        <button type="button" className="card review-prompt" onClick={() => openReview(dueWeek)}>
          <span className="review-prompt-kicker">{new Date().getDay() === 0 ? 'Hoy es domingo' : 'Te quedó pendiente'}</span>
          <b>Tu repaso de la semana</b>
          <span>Unos minutos: cómo te ha ido, qué opina Mentax y a qué te comprometes.</span>
        </button>
      )}

      <div className="stat-row">
        <div className="stat">
          <Ring pct={pct} label={`${pct}% del día hecho`} />
          <div>
            <b>{pct}%</b>
            <span>de tu día</span>
          </div>
        </div>
        <div className="stat">
          <span className="flame-badge"><Flame /></span>
          <div>
            <b>{run} {run === 1 ? 'día' : 'días'}</b>
            <span>de racha</span>
          </div>
        </div>
      </div>

      {weekGoals.length > 0 && weekReview && (
        <section className="card week-goals compact" aria-label="Objetivos de esta semana">
          <div className="card-head">
            <h2>Esta semana</h2>
            <span>{weekGoals.filter((g) => g.done).length} de {weekGoals.length}</span>
          </div>
          {weekGoals.map((g) => (
            <button key={g.id} type="button" className={`week-goal ${g.done ? 'done' : ''}`} aria-pressed={g.done} onClick={() => void toggleWeekGoal(weekReview.weekStart, g.id)}>
              <span className="box">{g.done && <Check />}</span>
              {g.text}
            </button>
          ))}
        </section>
      )}

      {MOMENTS.map((moment) => {
        const items = list.filter((t) => t.moment === moment)
        const isNight = moment === 'night'
        const count = items.length + (isNight ? 1 : 0)
        const done = items.filter((t) => doneIds.has(t.id)).length + (isNight && nightWritten ? 1 : 0)
        if (count === 0) return null
        return (
          <section key={moment} className="moment" aria-label={MOMENT_LABEL[moment]}>
            <h2><span>{MOMENT_LABEL[moment]}</span><span className="count">{done}/{count}</span></h2>
            {items.map((task) => {
              const isDone = doneIds.has(task.id)
              return (
                <div key={task.id} className={`task ${isDone ? 'done' : ''}`}>
                  <button type="button" className="task-check" aria-pressed={isDone} aria-label={isDone ? `Desmarcar «${task.title}»` : `Marcar «${task.title}» como hecha`} onClick={() => void toggleDone(task.id, today)}>
                    <span className="box">{isDone && <Check />}</span>
                  </button>
                  <button type="button" className="task-body" onClick={() => setSheet({ task })}>
                    <span className="task-text">
                      <span className="task-title">{task.title}</span>
                      {metaOf(task) && <span className="task-meta">{metaOf(task)}</span>}
                    </span>
                    <Tag kind={TAG_OF[task.origin]} />
                  </button>
                </div>
              )
            })}
            {isNight && (
              <div className={`task ${nightWritten ? 'done' : ''}`} key={completionId('night', today)}>
                <button type="button" className="task-check" aria-pressed={nightWritten} aria-label="La reflexión se marca sola al escribirla" onClick={() => go('night')}>
                  <span className="box">{nightWritten && <Check />}</span>
                </button>
                <button type="button" className="task-body" onClick={() => go('night')}>
                  <span className="task-text">
                    <span className="task-title">Reflexión de la noche</span>
                    <span className="task-meta">{nightWritten ? 'Hecha. Se marca sola al escribirla' : 'Tú eliges cuánto tiempo'}</span>
                  </span>
                  <Tag kind="mentax" />
                </button>
              </div>
            )}
          </section>
        )
      })}

      <button type="button" className="add-task" onClick={() => setSheet({ moment: 'afternoon' })}>+ Añadir tarea tuya</button>

      {sheet && <TaskSheet key={sheet.task?.id ?? 'new'} task={sheet.task} defaultMoment={sheet.moment} today={today} onClose={() => setSheet(null)} notify={notify} />}
    </div>
  )
}
