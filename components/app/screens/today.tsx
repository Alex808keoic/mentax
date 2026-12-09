'use client'

import { dayKey } from '@/lib/dates'
import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { BookOpen, ExternalLink, Plus } from 'lucide-react'
import { MOMENTS, MOMENT_LABEL, type Moment, type Task } from '@/lib/model'
import { completionId, dayProgress, streak, tasksOn } from '@/lib/plan/schedule'
import { extraFor, linkedTasksOn, withoutCovered } from '@/lib/plan/links'
import { currentWeekGoals, reviewForGoalsOf, reviewWeekFor } from '@/lib/plan/review'
import { ensureCookie } from '@/lib/ai/client'
import { openCookie, toggleDone, toggleStudyItem, toggleWeekGoal } from '@/lib/store/db'
import type { AppData } from '../data'
import { longDate } from '../format'
import { FortuneCookie } from '../cookie'
import { TaskSheet } from '../task-sheet'
import { ScreenSheet } from '../screen-sheet'
import { SCREEN_TEMPLATE } from '@/lib/plan/area-questions'
import { formatHours } from '@/lib/plan/screen'
import { colorOf, doneToday, isStudent, studySub, studyTitle, studyToday, type StudyItem } from '@/lib/plan/study'
import { StudySheet } from '../study-sheet'
import { AppHeader, AvatarButton, Check, Chevron, Flame, Ring, Section, tick, type Tab } from '../ui'

/** Debajo del nombre, solo lo que aporta: tu descripción o el objetivo al que te acerca. */
function subOf(task: Task): string {
  if (task.origin === 'goal') return task.note ?? ''
  return task.desc ?? ''
}

/** Una frase corta bajo el saludo: lo que queda, sin repetir el porcentaje. */
function leadLine(done: number, total: number): string {
  const left = total - done
  const hour = new Date().getHours()
  if (total === 0) return 'Hoy no tienes nada en el plan.'
  if (left <= 0) return 'Día completo. Disfruta del resto.'
  if (done === 0 && (hour >= 21 || hour < 6)) return 'Aún estás a tiempo: algo pequeño y tu reflexión.'
  return left === 1 ? 'Te queda una cosa para hoy.' : `Te quedan ${left} cosas para hoy.`
}

type SheetState = { task?: Task; moment?: Moment } | null

/** Una casilla que, al marcarse, salta un poco (solo en ese momento, no al cargar). */
function useJustChecked() {
  const [id, setId] = useState<string | null>(null)
  useEffect(() => {
    if (!id) return
    const t = setTimeout(() => setId(null), 400)
    return () => clearTimeout(t)
  }, [id])
  return [id, setId] as const
}

export function Today({ data, notify, go, openReview }: { data: AppData; notify: (m: string) => void; go: (tab: Tab) => void; openReview: (week: string) => void }) {
  const { today, me, tasks, completions, days, nights, cookie, reviews } = data
  const [sheet, setSheet] = useState<SheetState>(null)
  const [screenTask, setScreenTask] = useState<Task | null>(null)
  const [popped, setPopped] = useJustChecked()
  const isScreen = (t: Task) => t.templateId === SCREEN_TEMPLATE && !!data.screen

  // La frase de hoy, lista antes de abrir la galleta: hecha por Mentax con conexión; si no, del banco local.
  useEffect(() => {
    if (!cookie) void ensureCookie(today)
  }, [cookie, today])

  const dueWeek = reviewWeekFor(today, reviews, me ? dayKey(new Date(me.createdAt)) : undefined)
  const weekGoals = currentWeekGoals(today, reviews)
  const weekReview = reviewForGoalsOf(today, reviews)

  const nightWritten = !!nights.find((n) => n.date === today)?.text.trim()
  const shown = useMemo(() => withoutCovered(tasks, data.links, today), [tasks, data.links, today])
  const list = useMemo(() => tasksOn(shown, today), [shown, today])
  const doneIds = useMemo(() => new Set(completions.filter((c) => c.date === today).map((c) => c.taskId)), [completions, today])
  const linked = useMemo(() => linkedTasksOn(data.links, today), [data.links, today])
  const progress = dayProgress(shown, completions, today, extraFor(today, nightWritten, data.links, data.study))
  const forClass = useMemo(() => studyToday(data.study, today), [data.study, today])
  const student = isStudent(me?.occupation)
  const [studyItem, setStudyItem] = useState<StudyItem | 'new' | null>(null)
  const run = streak(days, today)
  const pct = progress.pct ?? 0

  const check = (id: string, wasDone: boolean, toggle: () => Promise<unknown>) => {
    if (!wasDone) {
      setPopped(id)
      tick()
    }
    void toggle()
  }

  return (
    <div className="screen today">
      <AppHeader right={<AvatarButton name={me?.name ?? ''} onClick={() => go('me')} />} />
      <div className="title-block">
        <p className="kicker">{longDate(today)}</p>
        <h1>Hola{me?.name ? `, ${me.name}` : ''}</h1>
        <p className="lead">{leadLine(progress.done, progress.total)}</p>
      </div>

      <div className="today-top">
        <div className="today-stats">
          <div className="today-stat">
            <Ring pct={pct} label={`${pct}% del día hecho`} />
            <div>
              <b>{pct}%</b>
              <span>de tu día</span>
            </div>
          </div>
          <div className="today-stat">
            <div>
              <b>{run}<Flame size={18} /></b>
              <span>{run === 1 ? 'día de racha' : 'días de racha'}</span>
            </div>
          </div>
        </div>

        <FortuneCookie phrase={cookie?.phrase ?? null} opened={!!cookie?.openedAt} onOpen={() => void openCookie(today)} />

        {dueWeek && (
          <div className="list">
            <button type="button" className="row accent" onClick={() => openReview(dueWeek)}>
              <span className="row-main">
                <span className="row-title">Tu repaso de la semana</span>
                <span className="row-sub">{new Date().getDay() === 0 ? 'Hoy es domingo · unos minutos' : 'Te quedó pendiente · unos minutos'}</span>
              </span>
              <Chevron />
            </button>
          </div>
        )}
      </div>

      {weekGoals.length > 0 && weekReview && (
        <Section title="Esta semana" meta={`${weekGoals.filter((g) => g.done).length} de ${weekGoals.length}`} label="Objetivos de esta semana">
          <div className="list with-lead">
            {weekGoals.map((g) => (
              <button key={g.id} type="button" className={`row ${g.done ? 'is-done' : ''}`} aria-pressed={g.done} onClick={() => check(g.id, g.done, () => toggleWeekGoal(weekReview.weekStart, g.id))}>
                <span className={`box ${popped === g.id ? 'pop' : ''}`}>{g.done && <Check />}</span>
                <span className="row-main"><span className="row-title">{g.text}</span></span>
              </button>
            ))}
          </div>
        </Section>
      )}

      {student && forClass.length > 0 && (
        <Section title="Para clase" meta={`${forClass.filter((i) => doneToday(i, today)).length}/${forClass.length}`} label="Deberes y exámenes">
          <div className="list with-lead">
            {forClass.map((item) => {
              const isDone = doneToday(item, today)
              return (
                <div key={item.id} className={`row task ${isDone ? 'is-done' : ''}`}>
                  <button type="button" className="task-check" aria-pressed={isDone} aria-label={isDone ? `Desmarcar «${studyTitle(item, today)}»` : `Marcar «${studyTitle(item, today)}» como hecho`} onClick={() => check(item.id, isDone, () => toggleStudyItem(item.id, today))}>
                    <span className={`box ${popped === item.id ? 'pop' : ''}`}>{isDone && <Check />}</span>
                  </button>
                  <button type="button" className="task-body" onClick={() => setStudyItem(item)}>
                    <span className="row-main">
                      <span className="row-title"><span className="subj-dot" style={{ '--c': colorOf(data.study, item.subject) } as CSSProperties} aria-hidden />{studyTitle(item, today)}</span>
                      <span className={`row-sub ${item.kind === 'exam' ? 'accent' : ''}`}>{studySub(item, today)}</span>
                    </span>
                  </button>
                </div>
              )
            })}
          </div>
        </Section>
      )}

      {MOMENTS.map((moment) => {
        const items = list.filter((t) => t.moment === moment)
        const fromApps = linked.filter((t) => t.moment === moment)
        const isNight = moment === 'night'
        const count = items.length + fromApps.length + (isNight ? 1 : 0)
        const done = items.filter((t) => doneIds.has(t.id)).length + fromApps.filter((t) => t.done).length + (isNight && nightWritten ? 1 : 0)
        if (count === 0) return null
        return (
          <Section key={moment} title={MOMENT_LABEL[moment]} meta={`${done}/${count}`} label={MOMENT_LABEL[moment]}>
            <div className="list with-lead">
              {items.map((task) => {
                const isDone = doneIds.has(task.id)
                const logged = isScreen(task) ? data.screen!.logs[today] : undefined
                const sub = isScreen(task) ? (logged !== undefined ? `Hoy: ${formatHours(logged)} · tu meta: ${formatHours(data.screen!.goal)}` : 'Toca para apuntar cuánto has estado') : subOf(task)
                return (
                  <div key={task.id} className={`row task ${isDone ? 'is-done' : ''}`}>
                    <button type="button" className="task-check" aria-pressed={isDone} aria-label={isDone ? `Desmarcar «${task.title}»` : `Marcar «${task.title}» como hecha`} onClick={() => (isScreen(task) ? setScreenTask(task) : check(task.id, isDone, () => toggleDone(task.id, today)))}>
                      <span className={`box ${popped === task.id ? 'pop' : ''}`}>{isDone && <Check />}</span>
                    </button>
                    <button type="button" className="task-body" onClick={() => (isScreen(task) ? setScreenTask(task) : setSheet({ task }))}>
                      <span className="row-main">
                        <span className="row-title">{task.title}</span>
                        {sub && <span className={`row-sub ${task.origin === 'goal' ? 'accent' : ''}`}>{sub}</span>}
                      </span>
                    </button>
                  </div>
                )
              })}
              {fromApps.map((t) => (
                <a key={t.id} className={`row task linked ${t.done ? 'is-done' : ''}`} href={t.url} target="_blank" rel="noopener noreferrer">
                  <span className="task-check" aria-hidden><span className="box">{t.done && <Check />}</span></span>
                  <span className="task-body">
                    <span className="row-main">
                      <span className="row-title">{t.title}</span>
                      <span className="row-sub">{t.done ? `Hecho en ${t.app === 'axthletics' ? 'Axthletics' : 'Finax'}` : `Se marca solo al hacerlo en ${t.app === 'axthletics' ? 'Axthletics' : 'Finax'}`}</span>
                    </span>
                    <ExternalLink size={16} strokeWidth={1.9} className="row-trail-icon" aria-hidden />
                  </span>
                </a>
              ))}
              {isNight && (
                <div className={`row task ${nightWritten ? 'is-done' : ''}`} key={completionId('night', today)}>
                  <button type="button" className="task-check" aria-pressed={nightWritten} aria-label="La reflexión se marca sola al escribirla" onClick={() => go('night')}>
                    <span className="box">{nightWritten && <Check />}</span>
                  </button>
                  <button type="button" className="task-body" onClick={() => go('night')}>
                    <span className="row-main"><span className="row-title">Reflexión de la noche</span></span>
                    <Chevron />
                  </button>
                </div>
              )}
            </div>
          </Section>
        )
      })}

      <div className="add-row">
        <button type="button" className="btn-link add-task" onClick={() => setSheet({ moment: 'afternoon' })}>
          <Plus size={18} strokeWidth={2.2} aria-hidden />Añadir tarea
        </button>
        {student && (
          <button type="button" className="btn-link add-task" onClick={() => setStudyItem('new')}>
            <BookOpen size={17} strokeWidth={2.2} aria-hidden />Apuntar deberes
          </button>
        )}
      </div>

      {studyItem && <StudySheet key={studyItem === 'new' ? 'new' : studyItem.id} item={studyItem === 'new' ? undefined : studyItem} study={data.study ?? { items: [] }} occupation={me?.occupation} today={today} onClose={() => setStudyItem(null)} notify={notify} />}
      {screenTask && data.screen && <ScreenSheet task={screenTask} today={today} screen={data.screen} onClose={() => setScreenTask(null)} notify={notify} />}
      {sheet && <TaskSheet key={sheet.task?.id ?? 'new'} task={sheet.task} defaultMoment={sheet.moment} today={today} onClose={() => setSheet(null)} notify={notify} />}
    </div>
  )
}
