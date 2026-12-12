/**
 * A qué día pertenece la reflexión. Funciones puras.
 * - Antes de las 7 de la mañana, todavía es la noche del día anterior.
 * - Si ayer no la escribiste, puedes escribirla hoy hasta que acabe el día («la de ayer», a destiempo).
 */
import { addDays, dayKey } from '../dates'
import type { DayKey } from '../model'

/** Hora a partir de la cual la reflexión ya es la del día nuevo. */
export const NIGHT_ROLLOVER_HOUR = 7

/** La noche de la reflexión: antes de las 7 de la mañana, todavía es la del día anterior. */
export function reflectionDate(today: DayKey, now: Date = new Date()): DayKey {
  return now.getHours() < NIGHT_ROLLOVER_HOUR ? addDays(today, -1) : today
}

/**
 * La reflexión de ayer que todavía se puede escribir hoy (hasta las 23:59), o null. Solo si ya es «de día»
 * (después de las 7; antes, la de ayer es la normal), si ayer no la escribiste y si ya usabas Mentax ayer.
 */
export function lateNightDate(today: DayKey, written: ReadonlySet<DayKey>, startedAt: number | undefined, now: Date = new Date()): DayKey | null {
  if (reflectionDate(today, now) !== today) return null
  const yesterday = addDays(today, -1)
  if (written.has(yesterday)) return null
  if (startedAt !== undefined && dayKey(new Date(startedAt)) > yesterday) return null
  return yesterday
}

/** True si la reflexión de `date` se está escribiendo a destiempo (después de su noche), para decírselo a la IA. */
export function isLateNight(date: DayKey, now: Date = new Date()): boolean {
  return date < reflectionDate(dayKey(now), now)
}
