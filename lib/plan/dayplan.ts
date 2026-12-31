/**
 * El plan de la tarde: de qué hora a qué hora estás libre, lo que tienes en medio (baloncesto, clases…) y las cosas
 * que quieres hacer. Mentax las coloca en cajas, con descansos, y te dice a qué hora acabas. Si vas tarde, las
 * recoloca desde ahora: una hora torcida no tira el resto. Funciones puras; las horas van en minutos desde las 00:00.
 */
import type { BoxTarget, BusySlot, Completion, DayKey, DayPlan, PlanItem, Task, TimeBox } from '../model'
import { completionId, weekdayIndex } from './schedule'
import { daysUntil, doneToday, whenText, type StudyState } from './study'
import { examNow, studyForDay } from './exam-boxes'
import { boxCounts, studyTarget, suggestMinutes, taskTarget } from './timebox'

const DAY_END = 23 * 60 + 55
/** Las que salen ya elegidas; más de 3 en una tarde casi nunca salen. */
export const PLAN_PICKED = 3
export const PLAN_MAX = 6
/** Hasta aquí no se avisa de que vas tarde. */
const LATE_AFTER = 10

export const toMinutes = (time: string): number => {
  const [h, m] = time.split(':').map(Number)
  return (h || 0) * 60 + (m || 0)
}

/** «17:05» */
export const toClock = (minutes: number): string => {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

export const nowMinutes = (date: Date = new Date()) => date.getHours() * 60 + date.getMinutes()
const up5 = (n: number) => Math.ceil(n / 5) * 5

/** La hora de acostarse en minutos; pasada la medianoche, sigue contando (00:30 → 1470). */
const sleepMinutes = (sleep: string) => {
  const m = toMinutes(sleep)
  return m < 12 * 60 ? m + 1440 : m
}

/** De ahora a las 20:30 (o hora y media antes de dormir). Si ya es más tarde, un rato corto; sin hueco antes de dormir, null. */
export function defaultWindow(now: number, sleep: string): { from: number; to: number } | null {
  const bed = sleepMinutes(sleep)
  const from = up5(Math.max(now, 7 * 60))
  let to = Math.min(20 * 60 + 30, bed - 90)
  if (to < from + 30) to = Math.min(from + 90, bed - 45, DAY_END)
  return to >= from + 15 ? { from, to } : null
}

/** Lo que ya tienes ese día: lo de solo hoy y lo que se repite. */
export function busyOn(slots: readonly BusySlot[], date: DayKey): BusySlot[] {
  return slots.filter((s) => (s.once ? s.once === date : s.days[weekdayIndex(date)])).sort((a, b) => a.from - b.from)
}

/** Dos horas o más ocupadas: mejor no poner ese día un repaso. */
export const isHeavyDay = (slots: readonly BusySlot[], date: DayKey) => busyOn(slots, date).reduce((sum, s) => sum + Math.max(0, s.to - s.from), 0) >= 120

/** El descanso de después: 10 minutos tras un rato largo, 5 tras uno corto. */
export const breakAfter = (minutes: number) => (minutes >= 40 ? 10 : 5)

/** Coloca cada cosa, por orden, en el primer hueco donde cabe entera. */
export function layout<T extends { minutes: number }>(items: readonly T[], from: number, to: number, busy: readonly Pick<BusySlot, 'from' | 'to'>[]): { placed: (T & { start: number })[]; out: T[] } {
  const gaps: { at: number; end: number }[] = []
  let at = from
  for (const b of [...busy].sort((x, y) => x.from - y.from)) {
    if (b.to <= at || b.from >= to) continue
    if (b.from > at) gaps.push({ at, end: b.from })
    at = Math.max(at, b.to)
  }
  if (at < to) gaps.push({ at, end: to })
  const placed: (T & { start: number })[] = []
  const out: T[] = []
  for (const item of items) {
    const gap = gaps.find((g) => up5(g.at) + item.minutes <= g.end)
    if (!gap) {
      out.push(item)
      continue
    }
    const start = up5(gap.at)
    placed.push({ ...item, start })
    gap.at = start + item.minutes + breakAfter(item.minutes)
  }
  return { placed: placed.sort((a, b) => a.start - b.start), out }
}

// ── Qué poner ───────────────────────────────────────────

export interface Candidate {
  key: string
  target: BoxTarget
  minutes: number
  /** Por qué ahora: «Para mañana». */
  why: string
  /** Menor = antes. */
  rank: number
}

interface DayContext {
  today: DayKey
  /** Las tareas de hoy (ya filtradas). */
  tasks: readonly Task[]
  completions: readonly Completion[]
  study: StudyState | null | undefined
  boxes: readonly TimeBox[]
}

/** Lo que queda por hacer hoy y se puede meter en una caja, de lo más urgente a lo menos. */
export function planCandidates({ today, tasks, completions, study, boxes }: DayContext): Candidate[] {
  const out: Candidate[] = []
  const add = (target: BoxTarget | null, why: string, rank: number, key: string) => {
    if (target) out.push({ key, target, minutes: suggestMinutes(target, boxes), why, rank })
  }
  for (const item of studyForDay(study, today, boxes)) {
    const target = studyTarget(item, today, study)
    const days = daysUntil(item.due, today)
    const now = examNow(item, boxes, today)
    if (now) {
      for (let i = 0; i < now.today; i++) add(target, `Rato ${now.done + i + 1} de ${now.total} · examen ${whenText(item.due, today)}`, days <= 2 ? 0.5 : 1.5, `${item.id}#${i}`)
      continue
    }
    if (doneToday(item, today)) continue
    if (item.kind === 'exam') {
      if (days <= 7) add(target, `Examen ${whenText(item.due, today)}`, days <= 1 ? 0.5 : 2.5, item.id)
    } else if (item.kind === 'project') add(target, `Entrega ${whenText(item.due, today)}`, days <= 2 ? 1 : 4, item.id)
    else add(target, `Para ${whenText(item.due, today)}`, days <= 1 ? 0 : days <= 3 ? 2 : 3, item.id)
  }
  const done = new Set(completions.map((c) => c.id))
  for (const task of tasks) {
    if (done.has(completionId(task.id, today))) continue
    add(taskTarget(task), task.origin === 'goal' ? 'Para tu objetivo' : 'De tu día', (task.origin === 'goal' ? 5 : task.origin === 'mine' ? 6 : 7) + (task.moment === 'night' ? 10 : 0), task.id)
  }
  return out.sort((a, b) => a.rank - b.rank)
}

// ── Cómo va ─────────────────────────────────────────────

export interface PlanRow extends PlanItem {
  target: BoxTarget
  done: boolean
}

/** Cada caja del plan con lo que es ahora y si está hecha. Lo que se ha borrado, desaparece. */
export function planRows(plan: DayPlan, { today, tasks, completions, study, boxes }: DayContext): PlanRow[] {
  return plan.items
    .flatMap((item): PlanRow[] => {
      const mine = boxes.filter((b) => b.planId === item.id)
      if (item.source === 'task') {
        const task = tasks.find((t) => t.id === item.refId)
        const target = task ? taskTarget(task) : null
        if (!target) return []
        return [{ ...item, target: { ...target, minutes: item.minutes, planId: item.id }, done: mine.some((b) => b.result === 'done') || completions.some((c) => c.id === completionId(item.refId, today)) }]
      }
      const found = study?.items.find((i) => i.id === item.refId)
      const target = found ? studyTarget(found, today, study) : null
      if (!found || !target) return []
      return [{ ...item, target: { ...target, minutes: item.minutes, planId: item.id }, done: found.kind === 'exam' ? mine.some(boxCounts) : doneToday(found, today) || mine.some((b) => b.result === 'done') }]
    })
    .sort((a, b) => a.start - b.start)
}

/** A qué hora acaba lo que queda. */
export const endOf = (items: readonly Pick<PlanItem, 'start' | 'minutes'>[]): number | null => (items.length ? Math.max(...items.map((i) => i.start + i.minutes)) : null)

/** Los minutos que llevas de retraso con la siguiente, o 0. */
export function lateBy(rows: readonly PlanRow[], now: number): number {
  const next = rows.find((r) => !r.done)
  const late = next ? now - next.start : 0
  return late > LATE_AFTER ? late : 0
}

/**
 * Recoloca lo que queda desde ahora. Se respeta tu hora de acabar (el rato libre no se toca): lo que no cabe sale del
 * plan, y `out` dice qué. Lo hecho se queda donde estaba.
 */
export function replan(plan: DayPlan, rows: readonly PlanRow[], now: number, busy: readonly BusySlot[]): { plan: DayPlan; out: PlanRow[] } {
  const { placed, out } = layout(rows.filter((r) => !r.done), now, plan.to, busy)
  const start = new Map(placed.map((p) => [p.id, p.start]))
  const gone = new Set(out.map((r) => r.id))
  return { plan: { ...plan, items: plan.items.filter((i) => !gone.has(i.id)).map((i) => ({ ...i, start: start.get(i.id) ?? i.start })).sort((a, b) => a.start - b.start) }, out }
}
