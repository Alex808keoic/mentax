/**
 * El reto de las flexiones, solo en la cuenta de Alex: el día 1 una flexión, el día 2 dos… hasta el día 365.
 *
 * Cada día es una tarea «solo hoy» suya, con un id que sale de la fecha: cuenta en el % del día, la ve Mentax por
 * la noche y viaja a la nube como las demás, sin repetirse aunque se abra en dos dispositivos. El número sale de
 * la fecha, así que saltarse un día no cambia el siguiente. Funciones puras; se guardan en `lib/store/db.ts`.
 */
import { parseDayKey } from '../dates'
import { LEGAL_EMAIL } from '../legal/content'
import type { Completion, DayKey, Task } from '../model'

export const PUSHUPS_TEMPLATE = 'reto-flexiones'
export const PUSHUPS_START: DayKey = '2027-01-01'
export const PUSHUPS_DAYS = 365
/** La propuesta normal de flexiones de Mentax (`proposals.ts`): con el reto, sobra. */
export const PUSHUPS_COVERS = 'sport-pushups'

/** Solo la cuenta del titular; la lista blanca no vale, porque en ella entra más gente. */
export function hasPushups(email: string | null | undefined): boolean {
  return email?.trim().toLowerCase() === LEGAL_EMAIL
}

/** Las flexiones de un día, que son también el número de día del reto; null si está fuera de los 365 días. */
export function pushupsOn(date: DayKey): number | null {
  // Redondeado: con el cambio de hora hay días de 23 y de 25 horas.
  const day = Math.round((parseDayKey(date).getTime() - parseDayKey(PUSHUPS_START).getTime()) / 86_400_000) + 1
  return day >= 1 && day <= PUSHUPS_DAYS ? day : null
}

export function pushupsTask(date: DayKey): Task | null {
  const count = pushupsOn(date)
  if (count === null) return null
  const at = parseDayKey(date).getTime()
  return {
    id: `${PUSHUPS_TEMPLATE}:${date}`,
    title: count === 1 ? 'Hacer 1 flexión' : `Hacer ${count} flexiones`,
    desc: '',
    moment: 'morning',
    days: [false, false, false, false, false, false, false],
    once: date,
    origin: 'mine',
    templateId: PUSHUPS_TEMPLATE,
    createdAt: at,
    updatedAt: at,
  }
}

/** Todas las flexiones hechas hasta ahora en el reto. */
export function pushupsTotal(completions: readonly Completion[]): number {
  return completions.filter((c) => c.taskId === `${PUSHUPS_TEMPLATE}:${c.date}`).reduce((sum, c) => sum + (pushupsOn(c.date) ?? 0), 0)
}
