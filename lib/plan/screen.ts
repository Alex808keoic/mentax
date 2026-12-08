/**
 * El tiempo de móvil: cada noche apuntas cuántas horas has estado (lo miras en «Bienestar digital") y Mentax
 * va ajustando tu límite hacia el que elegiste en las preguntas iniciales.
 *
 * - Empieza un poco por debajo de lo que dijiste que usas (no de golpe en tu meta).
 * - 3 días cumpliendo seguidos (desde el último cambio) → baja 30 minutos, sin pasar de tu meta.
 * - 2 días sin cumplir seguidos → sube 30 minutos, sin pasar de donde empezó.
 *
 * Funciones puras, para poder probarlas. Se guarda en ajustes como `screen`.
 */
import type { DayKey } from '../model'

export const SCREEN_STEP = 0.5
const DOWN_AFTER = 3
const UP_AFTER = 2

export interface ScreenState {
  /** La meta que eligió (horas). */
  goal: number
  /** Donde empezó el límite (horas). */
  start: number
  /** El límite de ahora (horas). */
  limit: number
  /** Horas apuntadas cada día. */
  logs: Record<DayKey, number>
  /** El último día en que cambió el límite: la cuenta de días seguidos empieza después. */
  changedOn?: DayKey
}

/** «Menos de 2 horas» … «Más de 6 horas» → el máximo de esa franja. */
const USE_TOP: Record<string, number> = { '2': 2, '4': 4, '6': 6, '8': 7 }

/** El límite con el que se empieza: una hora menos de lo que usa, pero nunca por debajo de la meta. */
export function startLimit(use: string | undefined, goal: number): number {
  const top = use ? USE_TOP[use] : undefined
  return top === undefined ? goal : Math.max(goal, top - 1)
}

/** Estado nuevo o ajustado a una meta (si la cambia, el límite se queda entre la meta y el inicio). */
export function screenStateFor(prev: ScreenState | null, use: string | undefined, goal: number): ScreenState {
  if (!prev) {
    const start = startLimit(use, goal)
    return { goal, start, limit: start, logs: {} }
  }
  if (prev.goal === goal) return prev
  const start = Math.max(goal, prev.start)
  return { ...prev, goal, start, limit: Math.min(start, Math.max(goal, prev.limit)) }
}

/** Apunta las horas de un día y ajusta el límite si toca. */
export function logScreenHours(state: ScreenState, date: DayKey, hours: number): { state: ScreenState; met: boolean; change: 'down' | 'up' | null } {
  const clean = Math.max(0, Math.round(hours * 4) / 4)
  const logs = { ...state.logs, [date]: clean }
  const met = clean <= state.limit
  // Solo cuentan los días desde el último cambio, del más reciente hacia atrás, y solo hasta hoy.
  const recent = Object.keys(logs)
    .filter((d) => d <= date && (!state.changedOn || d > state.changedOn))
    .sort()
    .reverse()
  const run = (ok: boolean) => {
    let n = 0
    for (const d of recent) {
      if (logs[d] <= state.limit === ok) n++
      else break
    }
    return n
  }
  let limit = state.limit
  let change: 'down' | 'up' | null = null
  if (met && run(true) >= DOWN_AFTER && limit > state.goal) {
    limit = Math.max(state.goal, limit - SCREEN_STEP)
    change = 'down'
  } else if (!met && run(false) >= UP_AFTER && limit < state.start) {
    limit = Math.min(state.start, limit + SCREEN_STEP)
    change = 'up'
  }
  return { state: { ...state, logs, limit, ...(change ? { changedOn: date } : {}) }, met, change }
}

/** 2 → «2 h»; 2.5 → «2 h 30 min»; 0.75 → «45 min». */
export function formatHours(hours: number): string {
  const total = Math.round(hours * 60)
  const h = Math.floor(total / 60)
  const m = total % 60
  if (h === 0) return `${m} min`
  return m ? `${h} h ${m} min` : `${h} h`
}

/** La tarea diaria: «Menos de 2 h 30 min de móvil hoy». */
export const screenTaskTitle = (limit: number) => `Menos de ${formatHours(limit)} de móvil hoy`

/** ¿Es una tarea del móvil con el nombre que pone Mentax? (si la renombraste, se respeta). */
export const isScreenTitle = (title: string) => /^Menos de .+ de móvil hoy$/.test(title)
