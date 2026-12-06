'use client'

import { useEffect, useMemo, useState } from 'react'
import { greeting } from '@/lib/dates'
import { MOMENTS, MOMENT_LABEL, type Moment, type Task } from '@/lib/model'
import { completionId, dayProgress, daysText, streak, tasksOn } from '@/lib/plan/schedule'
import { localPhrase } from '@/lib/plan/phrases'
import { db, openCookie, saveCookie, toggleDone } from '@/lib/store/db'
import type { AppData } from '../data'
import { FortuneCookie } from '../cookie'
import { TaskSheet } from '../task-sheet'
import { Check, Flame, Ring, Tag, type Tab, type TagKind } from '../ui'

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

type SheetState = { task?: Task; moment?: Moment } | null

export function Today({ data, notify, go }: { data: AppData; notify: (m: string) => void; go: (tab: Tab) => void }) {
  const { today, me, tasks, completions, days, nights, cookie } = data
  const [sheet, setSheet] = useState<SheetState>(null)

  // La frase de hoy, lista antes de abrir la galleta. Sin conexión, del banco local.
  useEffect(() => {
    if (cookie) return
    void db.cookies.get(today).then((existing) => {
      if (!existing) return saveCookie({ date: today, phrase: localPhrase(today, me?.name ?? ''), source: 'local' })
    })
  }, [cookie, today, me?.name])

  const nightWritten = !!nights.find((n) => n.date === today)?.text.trim()
  const list = useMemo(() => tasksOn(tasks, today), [tasks, today])
  const doneIds = useMemo(() => new Set(completions.filter((c) => c.date === today).map((c) => c.taskId)), [completions, today])
  const progress = dayProgress(tasks, completions, today, { total: 1, done: nightWritten ? 1 : 0 })
  const run = streak(days, today)
  const pct = progress.pct ?? 0

  return (
    <div className="screen today">
      <header className="screen-head">
        <div>
          <p className="kicker">{shortDate(today)}</p>
          <h1>{greeting()}{me?.name ? `, ${me.name}` : ''}</h1>
        </div>
        <button type="button" className="avatar" onClick={() => go('me')} aria-label="Ir a Tú">{(me?.name || 'M').charAt(0).toUpperCase()}</button>
      </header>

      <FortuneCookie phrase={cookie?.phrase ?? null} opened={!!cookie?.openedAt} onOpen={() => void openCookie(today)} />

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
