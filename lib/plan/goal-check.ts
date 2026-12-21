/**
 * «¿Lo has cumplido?»: Mentax mira tus noches y tu rutina de la semana y te dice, con pruebas, si crees haber
 * cumplido un objetivo de la semana. Funciones puras.
 *
 * Mentax no puede inventarse nada: cada cosa que diga tiene que apoyarse en una prueba (una frase literal de una
 * noche o una tarea de la rutina de ese día). Las pruebas se comprueban aquí contra los datos de verdad; si no
 * queda ninguna, la respuesta es siempre «no lo sé».
 */
import { addDays } from '../dates'
import { dayChat, dayText } from './journal'
import type { ChatLine, Completion, DayKey, GoalEvidence, GoalVerdict, Night, Task } from '../model'
import { linkedTasksOn, withoutCovered, type Links } from './links'
import { completionId, DAY_NAME, tasksOn, weekdayIndex } from './schedule'
import { formatHours, type ScreenState } from './screen'

/** Lo que Mentax ve de un día para decidir. */
export interface GoalCheckDay {
  dia: DayKey
  diaSemana: string
  tareas: { tarea: string; hecha: boolean }[]
  /** Lo que escribió esa noche. */
  noche?: string
  /** Lo que escribió después, hablando con Mentax esa noche. */
  chat?: string[]
  /** Horas de móvil que apuntó ese día. */
  movil?: string
}

export const VERDICTS: readonly GoalVerdict[] = ['cumplido', 'aMedias', 'noCumplido', 'sinDatos']

export const NO_DATA_TEXT = 'No lo sé. En tus noches de esta semana no has contado nada sobre esto y en tu rutina no hay ninguna tarea que tenga que ver, así que no tengo datos para decírtelo sin inventármelo. Si lo cuentas en tu reflexión de esta noche, o lo marcas tú, lo tendré en cuenta.'

/** El nombre corto de lo que ha dicho Mentax (la semana sin acabar se dice distinto). */
export function verdictLabel(v: GoalVerdict, weekOver: boolean): string {
  if (v === 'cumplido') return 'Lo has cumplido'
  if (v === 'aMedias') return weekOver ? 'Lo has cumplido a medias' : 'Lo llevas a medias'
  if (v === 'noCumplido') return weekOver ? 'No lo has cumplido' : 'Todavía no'
  return 'No lo sé'
}

const clip = (t: string, max: number) => {
  const s = t.trim().replace(/\s+/g, ' ')
  return s.length > max ? `${s.slice(0, max)}…` : s
}

const existedBy = (task: Task, date: DayKey) => !!task.once || new Date(task.createdAt).getTime() <= new Date(`${date}T23:59:59`).getTime()

/** Los días de `from` a `to` (incluidos) con lo que hay de cada uno. */
export function goalCheckDays(input: { from: DayKey; to: DayKey; tasks: readonly Task[]; completions: readonly Completion[]; nights: readonly Night[]; links?: Links | null; screen?: ScreenState | null }): GoalCheckDay[] {
  const done = new Set(input.completions.map((c) => c.id))
  const byDate = new Map(input.nights.map((n) => [n.date, n]))
  const out: GoalCheckDay[] = []
  for (let d = input.from; d <= input.to; d = addDays(d, 1)) {
    const tareas = [
      ...tasksOn(withoutCovered(input.tasks.filter((t) => existedBy(t, d)), input.links, d), d).map((t) => ({ tarea: clip(t.title, 90), hecha: done.has(completionId(t.id, d)) })),
      ...linkedTasksOn(input.links, d).map((t) => ({ tarea: clip(t.title, 90), hecha: t.done })),
    ]
    const night = byDate.get(d)
    const all = night ? dayText(night) : ''
    const noche = all.trim() ? clip(all, 2500) : undefined
    const chat = (night ? dayChat(night) : []).filter((l: ChatLine) => l.role === 'me' && l.text.trim()).slice(-6).map((l) => clip(l.text, 400))
    const hours = input.screen?.logs[d]
    out.push({ dia: d, diaSemana: DAY_NAME[weekdayIndex(d)], tareas, ...(noche ? { noche } : {}), ...(chat.length ? { chat } : {}), ...(hours !== undefined ? { movil: formatHours(hours) } : {}) })
  }
  return out
}

/** Si hay algo que mirar: alguna noche escrita o alguna tarea en la rutina. Sin nada, ni se pregunta a la IA. */
export function hasData(days: readonly GoalCheckDay[]): boolean {
  return days.some((d) => d.noche || d.chat?.length || d.tareas.length || d.movil)
}

/** Para comparar textos: minúsculas, sin tildes, sin signos y con espacios simples. */
export function fold(t: string): string {
  return t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9ñ]+/g, ' ')
    .trim()
}

/**
 * Se queda solo con las pruebas que existen de verdad: la cita de una noche tiene que estar, palabra por palabra,
 * en lo que escribió ese día; la tarea, en su rutina de ese día (y si estaba hecha lo dicen los datos, no la IA).
 */
export function verifyEvidence(raw: unknown, days: readonly GoalCheckDay[]): GoalEvidence[] {
  if (!Array.isArray(raw)) return []
  const byDay = new Map(days.map((d) => [d.dia, d]))
  const out: GoalEvidence[] = []
  const seen = new Set<string>()
  for (const p of raw) {
    if (typeof p !== 'object' || p === null) continue
    const { dia, fuente, cita } = p as Record<string, unknown>
    if (typeof dia !== 'string' || typeof cita !== 'string') continue
    const day = byDay.get(dia)
    if (!day) continue
    const quote = cita.trim().replace(/^[«"“']+|[»"”']+$/g, '').replace(/\s+/g, ' ').trim()
    const q = fold(quote)
    if (fuente === 'noche') {
      const written = fold([day.noche ?? '', ...(day.chat ?? [])].join(' '))
      if (q.length < 6 || q.split(' ').length < 2 || !written.includes(q) || quote.length > 220) continue
      const key = `n|${dia}|${q}`
      if (seen.has(key)) continue
      seen.add(key)
      out.push({ dia, fuente: 'noche', cita: quote })
    } else if (fuente === 'rutina') {
      const task = day.tareas.find((t) => fold(t.tarea) === q) ?? (q.length >= 4 ? day.tareas.find((t) => fold(t.tarea).includes(q) || q.includes(fold(t.tarea))) : undefined)
      if (!task) continue
      const key = `r|${dia}|${fold(task.tarea)}`
      if (seen.has(key)) continue
      seen.add(key)
      out.push({ dia, fuente: 'rutina', cita: task.tarea, hecha: task.hecha })
    }
    if (out.length >= 8) break
  }
  return out.sort((a, b) => (a.dia < b.dia ? -1 : a.dia > b.dia ? 1 : 0))
}

/**
 * La respuesta final: sin pruebas que se sostengan no hay veredicto (aunque la IA diga otra cosa), y «cumplido»
 * necesita al menos una prueba a favor (una frase suya o una tarea hecha), no solo tareas sin marcar.
 */
export function settleVerdict(veredicto: unknown, explicacion: string, pruebas: GoalEvidence[]): { veredicto: GoalVerdict; explicacion: string; pruebas: GoalEvidence[] } {
  const v = (VERDICTS as readonly unknown[]).includes(veredicto) ? (veredicto as GoalVerdict) : 'sinDatos'
  if (v === 'sinDatos') return { veredicto: 'sinDatos', explicacion: explicacion || NO_DATA_TEXT, pruebas }
  if (!pruebas.length || !explicacion) return { veredicto: 'sinDatos', explicacion: NO_DATA_TEXT, pruebas: [] }
  if (v === 'cumplido' && !pruebas.some((p) => p.fuente === 'noche' || p.hecha)) return { veredicto: 'sinDatos', explicacion: NO_DATA_TEXT, pruebas: [] }
  return { veredicto: v, explicacion, pruebas }
}
