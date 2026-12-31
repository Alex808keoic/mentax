'use client'

import { addDays, dayKey } from '@/lib/dates'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { BookOpen, ExternalLink, Plus } from 'lucide-react'
import { MOMENTS, MOMENT_LABEL, type BoxTarget, type Moment, type Task } from '@/lib/model'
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
import { PUSHUPS_DAYS, PUSHUPS_TEMPLATE, pushupsOn, pushupsTotal } from '@/lib/plan/pushups'
import { colorOf, doneToday, isStudent, studySub, studyTitle, type StudyItem } from '@/lib/plan/study'
import { examNow, examNowText, studyForDay } from '@/lib/plan/exam-boxes'
import { studyTarget, taskTarget } from '@/lib/plan/timebox'
import { StudySheet } from '../study-sheet'
import { PlayButton } from '../box-sheet'
import { PlanEntry, PlanSection } from '../day-plan'
import { GoalCheckSheet, WeekGoalRow } from '../goal-check-sheet'
import { celebrate } from '../confetti'
import { reflectionDate, requestLateNight } from './night'
import { lateNightDate } from '@/lib/plan/night-day'
import { AppHeader, AvatarButton, Check, Chevron, Flame, Ring, Section, tick, type Tab } from '../ui'

/** Debajo del nombre, solo lo que aporta: tu descripción, el objetivo al que te acerca o por qué te lo propone hoy. */
function subOf(task: Task): string {
  if (task.origin === 'goal') return task.note ?? ''
  // «Para tu salud» no dice nada nuevo; «Mañana tienes examen de Historia», sí.
  return task.desc || (task.origin === 'mentax' && task.note && !task.note.startsWith('Para ') ? task.note : '')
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

/** La frase de ayer: lo que quedó, para marcar lo que se olvidó. */
function yesterdayLine(done: number, total: number): string {
  if (total === 0) return 'Ayer no tenías nada en el plan.'
  if (done >= total) return 'Lo completaste todo.'
  return '¿Se te olvidó marcar algo? Aún estás a tiempo.'
}

/** Ayer, solo con las tareas que ya existían entonces (las creadas hoy no cuentan para ayer). */
function existedBy(task: Task, date: string): boolean {
  return !!task.once || dayKey(new Date(task.createdAt)) <= date
}

const CHEER_KEY = 'mentax.cheered'
function readCheered(): string | null {
  try {
    return window.localStorage.getItem(CHEER_KEY)
  } catch {
    return null
  }
}
function writeCheered(date: string | null) {
  try {
    if (date) window.localStorage.setItem(CHEER_KEY, date)
    else window.localStorage.removeItem(CHEER_KEY)
  } catch {
    // Sin almacenamiento: puede repetirse la celebración, nada más.
  }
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

export function Today({ data, notify, go, openReview, openNight, openBox, openPlan }: { data: AppData; notify: (m: string) => void; go: (tab: Tab) => void; openReview: (week: string) => void; openNight: (date: string) => void; openBox: (target: BoxTarget) => void; openPlan: () => void }) {
  const { today, me, tasks, completions, days, nights, cookie, reviews } = data
  const [sheet, setSheet] = useState<SheetState>(null)
  const [onYesterday, setOnYesterday] = useState(false)
  const yesterday = addDays(today, -1)
  /** El día que se está viendo: hoy o ayer. */
  const date = onYesterday ? yesterday : today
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
  const [checking, setChecking] = useState<string | null>(null)
  const checked = checking ? weekGoals.find((g) => g.id === checking) : undefined

  const nightWritten = !!nights.find((n) => n.date === date)?.text.trim()
  const shown = useMemo(() => withoutCovered(onYesterday ? tasks.filter((t) => existedBy(t, date)) : tasks, data.links, date), [tasks, data.links, date, onYesterday])
  const planned = useMemo(() => tasksOn(shown, date), [shown, date])
  /** El reto de las flexiones (solo en la cuenta de Alex) va aparte, arriba. */
  const pushups = planned.find((t) => t.templateId === PUSHUPS_TEMPLATE)
  const list = planned.filter((t) => t !== pushups)
  const doneIds = useMemo(() => new Set(completions.filter((c) => c.date === date).map((c) => c.taskId)), [completions, date])
  const linked = useMemo(() => linkedTasksOn(data.links, date), [data.links, date])
  const progress = dayProgress(shown, completions, date, extraFor(date, nightWritten, data.links))
  const forClass = useMemo(() => studyForDay(data.study, today, data.boxes), [data.study, today, data.boxes])
  const student = isStudent(me?.occupation)
  const [studyItem, setStudyItem] = useState<StudyItem | 'new' | null>(null)
  const run = streak(days, today)
  const pct = progress.pct ?? 0

  // Día completo: confeti y vibración una vez por día, al completarlo (si fue en otra pestaña, al volver a Hoy).
  const ringRef = useRef<HTMLDivElement>(null)
  const [cheer, setCheer] = useState(false)
  const complete = !onYesterday && progress.total > 0 && progress.done >= progress.total
  useEffect(() => {
    if (onYesterday) return
    if (!complete) {
      if (readCheered() === today) writeCheered(null)
      return
    }
    if (readCheered() === today) return
    writeCheered(today)
    const go = setTimeout(() => {
      const r = ringRef.current?.getBoundingClientRect()
      celebrate(r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : undefined)
      setCheer(true)
    }, 180)
    const stop = setTimeout(() => setCheer(false), 900)
    return () => {
      clearTimeout(go)
      clearTimeout(stop)
    }
  }, [complete, today, onYesterday])

  /** «Empezar»: solo hoy, en lo que falta por hacer y no está ya en marcha. */
  const play = (target: BoxTarget | null, isDone: boolean) => (target && !isDone && !onYesterday && data.activeBox?.refId !== target.refId ? <PlayButton title={target.title} onClick={() => openBox(target)} /> : null)

  /** La reflexión: la de esta noche (o la de anoche, antes de las 7) se escribe; la de ayer ya escrita, se lee. */
  const openNightRow = () => {
    if (onYesterday && nightWritten && reflectionDate(today) !== yesterday) openNight(yesterday)
    else go('night')
  }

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
        <p className="kicker">{longDate(date)}</p>
        <h1>{onYesterday ? 'Tu día de ayer' : `Hola${me?.name ? `, ${me.name}` : ''}`}</h1>
        <p className="lead">{onYesterday ? yesterdayLine(progress.done, progress.total) : leadLine(progress.done, progress.total)}</p>
      </div>

      <div className="seg day-switch" role="radiogroup" aria-label="Qué día ver">
        <button type="button" role="radio" className={onYesterday ? 'on' : ''} aria-checked={onYesterday} onClick={() => setOnYesterday(true)}>Ayer</button>
        <button type="button" role="radio" className={onYesterday ? '' : 'on'} aria-checked={!onYesterday} onClick={() => setOnYesterday(false)}>Hoy</button>
      </div>

      <div className="today-top">
        <div className="today-stats">
          <div className={`today-stat ${cheer ? 'cheer' : ''}`} ref={ringRef}>
            <Ring pct={pct} label={`${pct}% del día hecho`} />
            <div>
              <b>{pct}%</b>
              <span>{onYesterday ? 'de ayer' : 'de tu día'}</span>
            </div>
          </div>
          <div className="today-stat">
            <div>
              <b>{run}<Flame size={18} /></b>
              <span>{run === 1 ? 'día de racha' : 'días de racha'}</span>
            </div>
          </div>
        </div>

        {!onYesterday && <FortuneCookie phrase={cookie?.phrase ?? null} opened={!!cookie?.openedAt} onOpen={() => void openCookie(today)} />}

        {!onYesterday && dueWeek && (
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
        {!onYesterday && <PlanEntry data={data} onOpen={openPlan} />}
      </div>

      <div className="desk-group today-extras">
      {!onYesterday && <PlanSection data={data} onStart={openBox} onEdit={openPlan} notify={notify} />}
      {pushups && (
        <Section title="Misión del día" meta={`Día ${pushupsOn(date)} de ${PUSHUPS_DAYS}`} label="Misión del día">
          <div className="list with-lead">
            <button type="button" className={`row task ${doneIds.has(pushups.id) ? 'is-done' : ''}`} aria-pressed={doneIds.has(pushups.id)} onClick={() => check(pushups.id, doneIds.has(pushups.id), () => toggleDone(pushups.id, date))}>
              <span className="task-check" aria-hidden><span className={`box ${popped === pushups.id ? 'pop' : ''}`}>{doneIds.has(pushups.id) && <Check />}</span></span>
              <span className="task-body">
                <span className="row-main">
                  <span className="row-title">{pushups.title}</span>
                  <span className="row-sub">{doneIds.has(pushups.id) ? `Llevas ${pushupsTotal(completions).toLocaleString('es-ES')} en total` : (pushupsOn(date) ?? 0) >= 20 ? 'Puedes repartirlas en tandas durante el día' : 'Una más cada día'}</span>
                </span>
              </span>
            </button>
          </div>
        </Section>
      )}

      {!onYesterday && weekGoals.length > 0 && weekReview && (
        <Section title="Esta semana" meta={`${weekGoals.filter((g) => g.done).length} de ${weekGoals.length}`} label="Objetivos de esta semana">
          <div className="list with-lead">
            {weekGoals.map((g) => (
              <WeekGoalRow key={g.id} goal={g} today={today} popped={popped === g.id} onToggle={() => check(g.id, g.done, () => toggleWeekGoal(weekReview.weekStart, g.id))} onOpen={() => setChecking(g.id)} />
            ))}
          </div>
        </Section>
      )}

      {!onYesterday && student && forClass.length > 0 && (
        <Section title="Para clase" meta={`${forClass.filter((i) => doneToday(i, today)).length}/${forClass.length}`} label="Deberes y exámenes" foot="Lo de clase no cuenta en el % de tu rutina.">
          <div className="list with-lead">
            {forClass.map((item) => {
              const isDone = doneToday(item, today)
              const spread = examNow(item, data.boxes, today)
              return (
                <div key={item.id} className={`row task ${isDone ? 'is-done' : ''}`}>
                  <button type="button" className="task-check" aria-pressed={isDone} aria-label={isDone ? `Desmarcar «${studyTitle(item, today)}»` : `Marcar «${studyTitle(item, today)}» como hecho`} onClick={() => check(item.id, isDone, () => toggleStudyItem(item.id, today))}>
                    <span className={`box ${popped === item.id ? 'pop' : ''}`}>{isDone && <Check />}</span>
                  </button>
                  <button type="button" className="task-body" onClick={() => setStudyItem(item)}>
                    <span className="row-main">
                      <span className="row-title"><span className="subj-dot" style={{ '--c': colorOf(data.study, item.subject) } as CSSProperties} aria-hidden />{studyTitle(item, today)}</span>
                      <span className={`row-sub ${item.kind === 'exam' ? 'accent' : ''}`}>{studySub(item, today)}</span>
                      {spread && <span className="row-sub">{examNowText(spread, today)}</span>}
                    </span>
                  </button>
                  {play(studyTarget(item, today, data.study), isDone && !spread?.today)}
                </div>
              )
            })}
          </div>
        </Section>
      )}

      </div>

      <div className="desk-group today-moments">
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
                const logged = isScreen(task) ? data.screen!.logs[date] : undefined
                const sub = isScreen(task) ? (logged !== undefined ? `${onYesterday ? 'Ayer' : 'Hoy'}: ${formatHours(logged)} · tu meta: ${formatHours(data.screen!.goal)}` : 'Toca para apuntar cuánto has estado') : subOf(task)
                return (
                  <div key={task.id} className={`row task ${isDone ? 'is-done' : ''}`}>
                    <button type="button" className="task-check" aria-pressed={isDone} aria-label={isDone ? `Desmarcar «${task.title}»` : `Marcar «${task.title}» como hecha`} onClick={() => (isScreen(task) ? setScreenTask(task) : check(task.id, isDone, () => toggleDone(task.id, date)))}>
                      <span className={`box ${popped === task.id ? 'pop' : ''}`}>{isDone && <Check />}</span>
                    </button>
                    <button type="button" className="task-body" onClick={() => (isScreen(task) ? setScreenTask(task) : setSheet({ task }))}>
                      <span className="row-main">
                        <span className="row-title">{task.title}</span>
                        {sub && <span className={`row-sub ${task.origin === 'goal' ? 'accent' : ''}`}>{sub}</span>}
                      </span>
                    </button>
                    {play(taskTarget(task), isDone)}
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
              {isNight && onYesterday && !(nightWritten || reflectionDate(today) === yesterday) && (
                lateNightDate(today, new Set(nights.filter((n) => n.text.trim()).map((n) => n.date)), me?.createdAt) === yesterday ? (
                  <div className="row task" key={completionId('night', date)}>
                    <span className="task-check" aria-hidden><span className="box" /></span>
                    <button type="button" className="task-body" onClick={() => { requestLateNight(yesterday); go('night') }}>
                      <span className="row-main">
                        <span className="row-title">Reflexión de la noche</span>
                        <span className="row-sub">No la escribiste · puedes escribirla hasta el final de hoy</span>
                      </span>
                      <Chevron />
                    </button>
                  </div>
                ) : (
                  <div className="row task" key={completionId('night', date)}>
                    <span className="task-check" aria-hidden><span className="box" /></span>
                    <span className="task-body">
                      <span className="row-main">
                        <span className="row-title">Reflexión de la noche</span>
                        <span className="row-sub">No la escribiste</span>
                      </span>
                    </span>
                  </div>
                )
              )}
              {isNight && (!onYesterday || nightWritten || reflectionDate(today) === yesterday) && (
                <div className={`row task ${nightWritten ? 'is-done' : ''}`} key={completionId('night', date)}>
                  <button type="button" className="task-check" aria-pressed={nightWritten} aria-label="La reflexión se marca sola al escribirla" onClick={openNightRow}>
                    <span className="box">{nightWritten && <Check />}</span>
                  </button>
                  <button type="button" className="task-body" onClick={openNightRow}>
                    <span className="row-main"><span className="row-title">Reflexión de la noche</span></span>
                    <Chevron />
                  </button>
                </div>
              )}
            </div>
          </Section>
        )
      })}

      </div>

      {!onYesterday && <div className="add-row">
        <button type="button" className="btn-link add-task" onClick={() => setSheet({ moment: 'afternoon' })}>
          <Plus size={18} strokeWidth={2.2} aria-hidden />Añadir tarea
        </button>
        {student && (
          <button type="button" className="btn-link add-task" onClick={() => setStudyItem('new')}>
            <BookOpen size={17} strokeWidth={2.2} aria-hidden />Apuntar deberes
          </button>
        )}
      </div>}

      {studyItem && <StudySheet key={studyItem === 'new' ? 'new' : studyItem.id} item={studyItem === 'new' ? undefined : studyItem} study={data.study ?? { items: [] }} occupation={me?.occupation} today={today} onClose={() => setStudyItem(null)} notify={notify} />}
      {checked && weekReview && <GoalCheckSheet key={checked.id} reviewWeek={weekReview.weekStart} goal={checked} today={today} onClose={() => setChecking(null)} notify={notify} />}
      {screenTask && data.screen && <ScreenSheet task={screenTask} today={date} yesterday={onYesterday} screen={data.screen} onClose={() => setScreenTask(null)} notify={notify} />}
      {sheet && <TaskSheet key={sheet.task?.id ?? 'new'} task={sheet.task} defaultMoment={sheet.moment} today={today} onClose={() => setSheet(null)} notify={notify} />}
    </div>
  )
}
