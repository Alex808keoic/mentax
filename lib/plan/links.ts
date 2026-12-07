/**
 * Lo que llega de Axthletics y Finax a través de AXIS (D-028 de AXIS): el entreno del día y si has apuntado
 * tus gastos. Mentax no los guarda como tareas: salen en su plan y se marcan solos según lo que haces en la
 * otra app. Funciones puras; la lectura de la nube está en `lib/ecosystem/links-pull.ts`.
 */
import type { DayKey, Moment } from '../model'

export const AXTHLETICS_URL = 'https://axthletics-app.vercel.app'
export const FINAX_URL = 'https://finax-app.vercel.app'

/** Lo último leído de la nube, guardado en el móvil para verlo sin conexión. */
export interface Links {
  /** Lunes de la semana a la que se refiere. */
  weekStart: DayKey
  /** El entreno de cada día de esa semana (si Axthletics lo comparte). */
  training?: { date: DayKey; title: string | null; done: boolean }[]
  /** Días con algo apuntado en Finax (si Finax lo comparte). Lista vacía = conectada pero sin nada apuntado. */
  movements?: DayKey[]
  updatedAt: number
}

export interface LinkedTask {
  id: 'link:training' | 'link:finax'
  app: 'axthletics' | 'finax'
  title: string
  moment: Moment
  done: boolean
  url: string
}

const mondayOf = (date: DayKey): DayKey => {
  const d = new Date(`${date}T12:00:00`)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Las tareas que vienen de las otras apps para un día. Solo de la semana leída: nada viejo. */
export function linkedTasksOn(links: Links | null | undefined, date: DayKey): LinkedTask[] {
  if (!links || links.weekStart !== mondayOf(date)) return []
  const out: LinkedTask[] = []
  const training = links.training?.find((d) => d.date === date)
  if (training?.title) out.push({ id: 'link:training', app: 'axthletics', title: `Entrenar: ${training.title}`, moment: 'afternoon', done: training.done, url: AXTHLETICS_URL })
  if (links.movements) out.push({ id: 'link:finax', app: 'finax', title: 'Apuntar en Finax lo que has gastado hoy', moment: 'night', done: links.movements.includes(date), url: FINAX_URL })
  return out
}

/** Lo que cuenta en el % del día sin ser una tarea tuya: la reflexión y lo de las otras apps. */
export function extraFor(date: DayKey, nightWritten: boolean, links: Links | null | undefined): { total: number; done: number } {
  const linked = linkedTasksOn(links, date)
  return { total: 1 + linked.length, done: (nightWritten ? 1 : 0) + linked.filter((t) => t.done).length }
}
