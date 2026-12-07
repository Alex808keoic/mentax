/**
 * El repaso del domingo, los objetivos de la semana y el ritmo de los objetivos. Funciones puras.
 */
import { addDays, parseDayKey, weekStart } from '../dates'
import type { DayKey, DayLog, Objective, WeekGoal, WeekReview } from '../model'
import { weekdayIndex } from './schedule'
import { weekdayAverages } from './week'

/**
 * La semana (su lunes) que toca repasar hoy, o null. El domingo se repasa la semana que acaba; si se
 * olvidó, el lunes todavía se puede repasar la anterior. Si ya está hecho (con compromiso), no toca.
 */
export function reviewWeekFor(today: DayKey, reviews: readonly Pick<WeekReview, 'weekStart' | 'committedAt'>[], since?: DayKey): DayKey | null {
  const idx = weekdayIndex(today)
  const week = idx === 6 ? weekStart(today) : idx === 0 ? addDays(weekStart(today), -7) : null
  if (!week) return null
  // Sin repaso de una semana que no has vivido con Mentax (empezaste el domingo o después).
  if (since && since > addDays(week, 5)) return null
  const done = reviews.find((r) => r.weekStart === week)?.committedAt
  return done ? null : week
}

/** La reseña de la que salen los objetivos de la semana de `today` (la del domingo anterior). */
export function reviewForGoalsOf(today: DayKey, reviews: readonly WeekReview[]): WeekReview | undefined {
  const previous = addDays(weekStart(today), -7)
  return reviews.find((r) => r.weekStart === previous && r.committedAt)
}

/** Los objetivos de la semana actual (los del compromiso del domingo). */
export function currentWeekGoals(today: DayKey, reviews: readonly WeekReview[]): WeekGoal[] {
  return reviewForGoalsOf(today, reviews)?.nextGoals ?? []
}

/** Sin IA: separa lo que escribe en objetivos («entrenar 3 días, dormir antes de las 12 y leer»). */
export function splitGoals(text: string): string[] {
  return text
    .split(/\n|;|,|\s+y\s+(?=[a-záéíóúñ])|\.\s+/i)
    .map((s) => s.trim().replace(/^[-•*\d.)\s]+/, '').replace(/\.$/, '').trim())
    .filter((s) => s.length >= 3)
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .slice(0, 6)
}

const DAY_MS = 86_400_000

/** «quedan 10 semanas», «quedan 5 días», «es hoy», «se pasó la fecha». */
export function timeLeft(due: DayKey, today: DayKey): string {
  const days = Math.round((parseDayKey(due).getTime() - parseDayKey(today).getTime()) / DAY_MS)
  if (days < 0) return 'se pasó la fecha'
  if (days === 0) return 'es hoy'
  if (days === 1) return 'queda 1 día'
  if (days < 14) return `quedan ${days} días`
  if (days < 92) return `quedan ${Math.round(days / 7)} semanas`
  return `quedan ${Math.round(days / 30)} meses`
}

export type Pace = 'ahead' | 'on' | 'behind' | 'none'

/** Con cifra y fecha: si va al ritmo para llegar (comparando con lo que tocaría a estas alturas). */
export function paceOf(o: Pick<Objective, 'kind' | 'target' | 'current' | 'due' | 'createdAt'>, today: DayKey): Pace {
  if (o.kind !== 'count' || !o.due || !o.target) return 'none'
  const start = o.createdAt
  const end = parseDayKey(o.due).getTime() + DAY_MS
  const now = parseDayKey(today).getTime() + DAY_MS / 2
  if (end <= start) return 'none'
  const expected = Math.min(1, Math.max(0, (now - start) / (end - start))) * o.target
  const current = o.current ?? 0
  if (current >= expected + Math.max(0.75, o.target * 0.1)) return 'ahead'
  if (current + Math.max(1, o.target * 0.15) < expected) return 'behind'
  return 'on'
}

export const PACE_TEXT: Record<Pace, string> = { ahead: 'vas por delante', on: 'vas a buen ritmo', behind: 'vas un poco por detrás', none: '' }

const WEEKDAY_PLURAL = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados', 'domingos']

/**
 * Patrones que se ven solo con los números (sin IA), para «Tú»: el mejor y el peor día de la semana.
 * Hacen falta al menos 3 semanas de datos para que no sea casualidad.
 */
export function localPatterns(logs: readonly DayLog[]): string[] {
  const withPlan = logs.filter((l) => l.total > 0)
  if (withPlan.length < 14) return []
  const avg = weekdayAverages(withPlan)
  const known = avg.map((v, i) => ({ v, i })).filter((x): x is { v: number; i: number } => x.v !== null)
  if (known.length < 5) return []
  const best = known.reduce((a, b) => (b.v > a.v ? b : a))
  const worst = known.reduce((a, b) => (b.v < a.v ? b : a))
  const rest = (skip: number) => {
    const others = known.filter((x) => x.i !== skip)
    return Math.round(others.reduce((s, x) => s + x.v, 0) / others.length)
  }
  const out: string[] = []
  if (rest(worst.i) - worst.v >= 15) out.push(`Los ${WEEKDAY_PLURAL[worst.i]} son tu día más flojo de rutina: ${worst.v} % de media, frente al ${rest(worst.i)} % del resto.`)
  if (best.v - rest(best.i) >= 10 && best.i !== worst.i) out.push(`Los ${WEEKDAY_PLURAL[best.i]} son tu mejor día: llegas al ${best.v} % de media.`)
  return out
}

/** Semanas (redondeadas) desde que empezó con Mentax. */
export function weeksSince(createdAt: number, now: number = Date.now()): number {
  return Math.max(0, Math.floor((now - createdAt) / (7 * DAY_MS)))
}
