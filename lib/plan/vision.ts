/**
 * «¿Qué vida quieres tener en el futuro?»: lo que la persona escribe con sus palabras. Mentax lo usa como brújula
 * en todo (la IA lo recibe en cada petición) y, a partir de ello, recomienda objetivos si ve que faltan.
 * Aquí, la parte pura: cuándo pedir ideas nuevas y cuáles enseñar. Funciones puras.
 */
import type { Horizon, Objective } from '../model'
import { sameIdea } from './feedback'

export const MAX_VISION = 1000

export interface GoalIdea {
  id: string
  title: string
  horizon: Horizon
  /** Una frase que lo conecta con la vida que quiere. */
  why: string
}

export interface GoalIdeas {
  /** Para qué visión y qué objetivos se pidieron (si cambian, toca pedir otras). */
  key: string
  items: GoalIdea[]
  /** Títulos que la persona ha descartado: no se vuelven a proponer. */
  dismissed: string[]
  updatedAt: number
}

const HOUR = 3_600_000
/** Si cambia la visión o los objetivos, se pide de nuevo pasado este tiempo (para no gastar IA a cada toque). */
export const IDEAS_AFTER_CHANGE = 6 * HOUR
/** Aunque nada cambie, una vez por semana se vuelve a mirar. */
export const IDEAS_EVERY = 7 * 24 * HOUR

export const normalize = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9ñ ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/** Huella de lo que se mandó: la visión y los objetivos activos. */
export function ideasKey(vision: string | undefined, objectives: readonly Objective[]): string {
  const active = objectives.filter((o) => o.status === 'active').map((o) => normalize(o.title)).sort()
  return `${normalize(vision ?? '')}|${active.join(';')}`
}

/** Si toca pedir ideas: hay visión y nunca se pidieron, cambió algo (y ha pasado un rato) o ha pasado una semana. */
export function ideasDue(state: GoalIdeas | null, vision: string | undefined, objectives: readonly Objective[], now: number): boolean {
  if (!vision?.trim()) return false
  if (!state) return true
  const age = now - state.updatedAt
  if (state.key !== ideasKey(vision, objectives)) return age >= IDEAS_AFTER_CHANGE
  return age >= IDEAS_EVERY
}

/** Las ideas que se enseñan: ni descartadas ni iguales a un objetivo que ya tiene. */
export function visibleIdeas(state: GoalIdeas | null, objectives: readonly Objective[]): GoalIdea[] {
  if (!state) return []
  const taken = new Set([...objectives.map((o) => normalize(o.title)), ...state.dismissed.map(normalize)])
  const alive = [...objectives.filter((o) => o.status === 'active').map((o) => o.title), ...state.dismissed]
  return state.items.filter((i) => !taken.has(normalize(i.title)) && !alive.some((t) => sameIdea(t, i.title)))
}

/** Lo nuevo que llega de la IA, sin repetir descartadas ni objetivos que ya tiene; como mucho 3. */
export function mergeIdeas(prev: GoalIdeas | null, items: GoalIdea[], key: string, objectives: readonly Objective[], now: number): GoalIdeas {
  const next: GoalIdeas = { key, items, dismissed: prev?.dismissed ?? [], updatedAt: now }
  return { ...next, items: visibleIdeas(next, objectives).slice(0, 3) }
}

export function dismissIdea(state: GoalIdeas, id: string): GoalIdeas {
  const idea = state.items.find((i) => i.id === id)
  if (!idea) return state
  return { ...state, items: state.items.filter((i) => i.id !== id), dismissed: [...state.dismissed, idea.title].slice(-30) }
}

/** Lo que Mentax ve en ti al leer la vida que quieres: se te enseña y la IA lo tiene siempre en cuenta. */
export interface VisionRead {
  /** 3–5 frases para la persona: cómo es y qué le importa, según lo que escribió. */
  text: string
  /** 2–4 valores («Libertad», «Creatividad»…). */
  values: string[]
  /** Nota interna para la IA: cómo acompañarle (no se enseña). */
  note: string
  /** Para qué visión se hizo (normalizada): si la cambia, se vuelve a leer. */
  for: string
  createdAt: number
}

/** La lectura vale si se hizo para la visión de ahora. */
export function readFits(read: VisionRead | null | undefined, vision: string | undefined): read is VisionRead {
  return !!read && !!vision?.trim() && read.for === normalize(vision)
}
