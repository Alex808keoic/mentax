/**
 * El plan del día: qué tareas tocan cada día, cuánto se ha hecho y la racha. Funciones puras.
 */
import { addDays, parseDayKey } from '../dates'
import { MOMENTS, type Completion, type DayKey, type DayLog, type Task } from '../model'

export const ALL_DAYS: readonly boolean[] = [true, true, true, true, true, true, true]
export const NO_DAYS: readonly boolean[] = [false, false, false, false, false, false, false]
const DAY_LETTER = ['L', 'M', 'X', 'J', 'V', 'S', 'D']
export const DAY_NAME = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo']

/** Lunes = 0 … domingo = 6. */
export function weekdayIndex(date: DayKey): number {
  return (parseDayKey(date).getDay() + 6) % 7
}

export function isOn(task: Pick<Task, 'days' | 'once'>, date: DayKey): boolean {
  if (task.once) return task.once === date
  return task.days[weekdayIndex(date)] === true
}

/** Las tareas de un día, por momento y por orden de creación. */
export function tasksOn(tasks: readonly Task[], date: DayKey): Task[] {
  return tasks
    .filter((t) => isOn(t, date))
    .sort((a, b) => MOMENTS.indexOf(a.moment) - MOMENTS.indexOf(b.moment) || a.createdAt - b.createdAt)
}

export const completionId = (taskId: string, date: DayKey) => `${taskId}|${date}`

export interface DayProgress {
  done: number
  total: number
  /** 0–100; null si no hay nada en el plan. */
  pct: number | null
}

/**
 * Lo hecho de un día. `extra`: lo que cuenta sin ser una tarea guardada (la reflexión de la noche, que se
 * marca sola al escribirla).
 */
export function dayProgress(tasks: readonly Task[], completions: readonly Completion[], date: DayKey, extra: { total: number; done: number } = { total: 0, done: 0 }): DayProgress {
  const today = tasksOn(tasks, date)
  const doneIds = new Set(completions.filter((c) => c.date === date).map((c) => c.taskId))
  const done = today.filter((t) => doneIds.has(t.id)).length + extra.done
  const total = today.length + extra.total
  return { done, total, pct: total > 0 ? Math.round((done / total) * 100) : null }
}

/** Un día «cuenta» para la racha si se hizo al menos la mitad del plan. */
export function dayCounts(log: Pick<DayLog, 'done' | 'total'> | undefined): boolean {
  return !!log && log.total > 0 && log.done * 2 >= log.total
}

/**
 * Días seguidos cumpliendo al menos la mitad del plan, hasta hoy. Hoy suma si ya se ha cumplido; si aún no,
 * la racha no se rompe hasta que acabe el día. Un día sin nada en el plan no suma ni rompe; un día sin abrir
 * Mentax (sin registro) la rompe.
 */
export function streak(logs: readonly DayLog[], today: DayKey): number {
  const byDate = new Map(logs.map((l) => [l.date, l]))
  let count = 0
  let day = dayCounts(byDate.get(today)) ? today : addDays(today, -1)
  for (let guard = 0; guard < 3660; guard++) {
    const log = byDate.get(day)
    if (!log) break
    if (log.total > 0) {
      if (!dayCounts(log)) break
      count += 1
    }
    day = addDays(day, -1)
  }
  return count
}

/** «Cada día», «Entre semana», «Fines de semana», «L, X, V», «Solo hoy». */
export function daysText(days: readonly boolean[], once?: DayKey): string {
  if (once) return 'Solo hoy'
  const n = days.filter(Boolean).length
  if (n === 7) return 'Cada día'
  if (n === 0) return 'Ningún día'
  if (n === 5 && days.slice(0, 5).every(Boolean)) return 'Entre semana'
  if (n === 2 && days[5] && days[6]) return 'Fines de semana'
  return DAY_LETTER.filter((_, i) => days[i]).join(', ')
}

/** El siguiente día (desde mañana) en que toca una tarea que se repite, o null si ninguno. */
export function nextDayOn(task: Pick<Task, 'days' | 'once'>, from: DayKey): DayKey | null {
  if (task.once) return task.once > from ? task.once : null
  for (let i = 1; i <= 7; i++) {
    const d = addDays(from, i)
    if (isOn(task, d)) return d
  }
  return null
}
