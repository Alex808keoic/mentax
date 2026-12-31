/**
 * Lo que la persona le dice a Mentax de sus propuestas: «hoy no» o «nunca». Antes, borrar una no
 * quedaba apuntado en ningún sitio: contaba como «nunca propuesta» y volvía de las primeras al día siguiente.
 *
 * Funciones puras. Se guarda en ajustes como `planFeedback` (viaja a tu copia en la nube; nunca a AXIS).
 */
import { parseDayKey } from '../dates'
import type { AreaId, DayKey } from '../model'
import { topicsOf } from './recall'

export interface Rejection {
  id: string
  title: string
  kind: 'today' | 'never'
  date: DayKey
  /** La plantilla de la que salía, si el nombre era el suyo (no uno puesto por la IA). */
  templateId?: string
  area?: AreaId
  objectiveId?: string
}

const MAX_NEVER = 40
const MAX_TODAY = 40

export const daysBetween = (from: DayKey, to: DayKey) => Math.round((parseDayKey(to).getTime() - parseDayKey(from).getTime()) / 86_400_000)

/** Añade un «no». Los de «nunca» no se repiten; de los de «hoy no», solo cuentan los últimos. */
export function addRejection(list: readonly Rejection[], next: Rejection): Rejection[] {
  const never = list.filter((r) => r.kind === 'never')
  const today = list.filter((r) => r.kind === 'today')
  if (next.kind === 'never') return [...never.filter((r) => !sameIdea(r.title, next.title)), next].slice(-MAX_NEVER).concat(today)
  return [...never, ...[...today, next].slice(-MAX_TODAY)]
}

/** Vuelve a dejar que la proponga (desde «Tú»). */
export const forgive = (list: readonly Rejection[], id: string): Rejection[] => list.filter((r) => r.id !== id)

/** Cuántos días descansa una tarea según las veces que ha dicho «hoy no» en los últimos 60: 5, 21 y luego 90. */
export function restDays(times: number): number {
  return times <= 0 ? 0 : times === 1 ? 5 : times === 2 ? 21 : 90
}

/** ¿Está descansando esta plantilla (o la quitó para siempre)? */
export function isResting(templateId: string, list: readonly Rejection[], date: DayKey): boolean {
  const mine = list.filter((r) => r.templateId === templateId)
  if (mine.some((r) => r.kind === 'never')) return true
  const recent = mine.filter((r) => daysBetween(r.date, date) <= 60).map((r) => r.date).sort()
  const last = recent.at(-1)
  return !!last && daysBetween(last, date) < restDays(recent.length)
}

// ── La misma idea con otras palabras ────────────────────

const SYNONYMS: readonly [RegExp, string][] = [
  [/^(orden|recog|limpi)/, 'orden'],
  [/^(camin|pase|andar|anda$)/, 'camin'],
  [/^(estud|repas)/, 'estud'],
  [/^(correr?$|corr$|runnin)/, 'corr'],
  [/^(habita|cuart)/, 'cuart'],
  [/^(telef|movil|pantal)/, 'movil'],
]
/** Palabras de relleno en el nombre de una tarea. */
const FILLER = /^(minut|segund|seri|hech|list|dej|dia|vec|vez|algo|empez|solo|desp|mient|tod|prim|medi|cort|peque|larg|levant|despier)/

/** De qué va una tarea, sin tiempos ni relleno: «Recoger el cuarto 10 minutos» → orden, cuarto. */
export function ideaOf(title: string): Set<string> {
  const out = new Set<string>()
  for (const raw of topicsOf(title)) {
    if (raw.startsWith('#') || FILLER.test(raw)) continue
    out.add(SYNONYMS.find(([re]) => re.test(raw))?.[1] ?? raw)
  }
  return out
}

/** ¿Son la misma tarea dicha de otra forma? Con una sola palabra importante tienen que coincidir del todo. */
export function sameIdea(a: string, b: string): boolean {
  const x = ideaOf(a)
  const y = ideaOf(b)
  if (!x.size || !y.size) return a.trim().toLowerCase() === b.trim().toLowerCase()
  const shared = [...x].filter((w) => y.has(w)).length
  const min = Math.min(x.size, y.size)
  return min === 1 ? shared === 1 && x.size === y.size : shared / min >= 0.6
}
