/**
 * «¿Has completado esta misión?»: cada cierto tiempo, al abrir Mentax, pregunta por un objetivo.
 * Los de corto plazo cada 2 semanas, los de medio cada mes y los de largo cada 3 meses; si un objetivo
 * tiene fecha y ya ha pasado, pregunta enseguida. Como mucho una pregunta al día. Funciones puras.
 */
import { dayKey } from '../dates'
import type { DayKey, Horizon, Objective } from '../model'

/** Días entre preguntas, según el plazo. */
export const CHECK_EVERY: Record<Horizon, number> = { short: 14, medium: 30, long: 90 }
export const CHECK_EVERY_TEXT: Record<Horizon, string> = { short: 'en 2 semanas', medium: 'en un mes', long: 'en 3 meses' }
export const HORIZON_KICKER: Record<Horizon, string> = { short: 'Objetivo a corto plazo', medium: 'Objetivo a medio plazo', long: 'Objetivo a largo plazo' }

const DAY = 86_400_000
const ORDER: Horizon[] = ['short', 'medium', 'long']

/** Día desde el que se cuenta: la última vez que se preguntó (o se tocó) o, si nunca, cuando se creó. */
function lastCheck(o: Objective): number {
  return o.checkedAt ?? o.createdAt
}

/** La fecha ha pasado y no se ha preguntado desde entonces. */
export function pastDue(o: Objective, today: DayKey): boolean {
  return !!o.due && o.due < today && dayKey(new Date(lastCheck(o))) <= o.due
}

export function needsCheck(o: Objective, today: DayKey, now: number): boolean {
  if (o.status !== 'active') return false
  if (pastDue(o, today)) return true
  return now - lastCheck(o) >= CHECK_EVERY[o.horizon] * DAY
}

/** El objetivo por el que preguntar hoy (o null): primero los de fecha pasada, luego los de plazo más corto y los que llevan más sin preguntarse. */
export function nextCheckin(objectives: readonly Objective[], today: DayKey, now: number, askedOn?: string | null): Objective | null {
  if (askedOn === today) return null
  const due = objectives.filter((o) => needsCheck(o, today, now))
  due.sort((a, b) => Number(pastDue(b, today)) - Number(pastDue(a, today)) || ORDER.indexOf(a.horizon) - ORDER.indexOf(b.horizon) || lastCheck(a) - lastCheck(b))
  return due[0] ?? null
}

/** Debajo del objetivo: desde cuándo o qué fecha tenía. */
export function checkinSub(o: Objective, today: DayKey, now: number): string {
  if (pastDue(o, today)) return 'Su fecha ya ha pasado'
  const days = Math.round((now - lastCheck(o)) / DAY)
  const since = o.checkedAt ? 'Te pregunté' : 'Lo apuntaste'
  if (days >= 60) return `${since} hace ${Math.round(days / 30)} meses`
  if (days >= 28) return `${since} hace un mes`
  return `${since} hace ${Math.round(days / 7)} semanas`
}
