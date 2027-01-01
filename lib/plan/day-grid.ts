/**
 * El calendario del día: cada cosa es un bloque que va de una hora a otra. Junta lo del plan (tareas y deberes con su
 * hora) y lo que pones tú a mano (estudiar, baloncesto…). Aquí están las cuentas: qué bloques hay, cómo se reparten el
 * ancho si se pisan y a qué hora cae lo que tocas o arrastras. Funciones puras; las horas, en minutos desde las 00:00.
 */
import type { BusySlot, DayKey } from '../model'
import { busyOn, type PlanRow } from './dayplan'

/** De 15 en 15: con el dedo no se acierta más fino. Para una hora exacta está la ficha. */
export const SNAP = 15
export const DAY_MINUTES = 24 * 60
/** La última hora que se puede escribir: el selector de hora no tiene «24:00». */
export const LAST_MINUTE = DAY_MINUTES - 1
/** Un bloque más corto se dibuja como si durara esto, para que se lea y se pueda tocar. */
export const MIN_SHOWN = 20
/** Lo que dura un bloque nuevo si no dices otra cosa. */
export const NEW_MINUTES = 60

export interface GridBlock {
  /** Único en el día: `plan:…` o `slot:…`. */
  key: string
  id: string
  /** `plan`: una tarea o unos deberes con hora. `slot`: lo que has puesto a mano. */
  kind: 'plan' | 'slot'
  title: string
  from: number
  to: number
  color?: string
  done: boolean
  /** Se repite otros días. */
  repeats: boolean
}

/** Los bloques de un día, por hora. Las filas del plan solo son de hoy. */
export function dayBlocks(rows: readonly PlanRow[], busy: readonly BusySlot[], date: DayKey): GridBlock[] {
  return [
    ...rows.map((r): GridBlock => ({ key: `plan:${r.id}`, id: r.id, kind: 'plan', title: r.target.title, from: r.start, to: Math.min(DAY_MINUTES, r.start + r.minutes), ...(r.target.color ? { color: r.target.color } : {}), done: r.done, repeats: false })),
    ...busyOn(busy, date).map((s): GridBlock => ({ key: `slot:${s.id}`, id: s.id, kind: 'slot', title: s.title, from: s.from, to: s.to, ...(s.color ? { color: s.color } : {}), done: false, repeats: !s.once })),
  ].sort((a, b) => a.from - b.from || b.to - a.to)
}

export type Placed<T> = T & { col: number; cols: number }

/** Los que se pisan se ponen uno al lado del otro; los demás ocupan todo el ancho. */
export function withColumns<T extends { from: number; to: number }>(blocks: readonly T[]): Placed<T>[] {
  const end = (b: T) => Math.max(b.to, b.from + MIN_SHOWN)
  const out: Placed<T>[] = []
  let group: Placed<T>[] = []
  let ends: number[] = []
  const close = () => {
    for (const b of group) b.cols = ends.length
    out.push(...group)
    group = []
    ends = []
  }
  for (const b of [...blocks].sort((x, y) => x.from - y.from || y.to - x.to)) {
    if (ends.length && ends.every((e) => e <= b.from)) close()
    const free = ends.findIndex((e) => e <= b.from)
    const col = free < 0 ? ends.length : free
    ends[col] = end(b)
    group.push({ ...b, col, cols: 1 })
  }
  close()
  return out
}

const snap = (m: number) => Math.round(m / SNAP) * SNAP

/** Un bloque movido: dura lo mismo y no se sale del día. */
export function moved(block: { from: number; to: number }, by: number): { from: number; to: number } {
  const length = block.to - block.from
  const from = Math.max(0, Math.min(LAST_MINUTE - length, snap(block.from + by)))
  return { from, to: from + length }
}

/** Un bloque estirado o encogido por abajo: 15 minutos como poco. */
export function resized(block: { from: number; to: number }, by: number): { from: number; to: number } {
  return { from: block.from, to: Math.max(block.from + SNAP, Math.min(LAST_MINUTE, snap(block.to + by))) }
}

/** Arrastrar en un hueco, hacia abajo o hacia arriba: de qué hora a qué hora. */
export function dragged(a: number, b: number): { from: number; to: number } {
  const from = Math.max(0, Math.floor(Math.min(a, b) / SNAP) * SNAP)
  return { from, to: Math.min(LAST_MINUTE, Math.max(from + SNAP, snap(Math.max(a, b)))) }
}

/** Tocar un hueco: empieza en la media hora de donde tocas y dura una hora, o hasta lo siguiente si llega antes. */
export function tapped(at: number, blocks: readonly { from: number; to: number }[]): { from: number; to: number } {
  const half = Math.max(0, Math.min(DAY_MINUTES - 30, Math.floor(at / 30) * 30))
  // Si esa media hora ya está cogida por arriba, empieza donde acaba lo otro.
  const from = Math.max(half, ...blocks.filter((b) => b.from <= half && b.to > half && b.to <= at).map((b) => b.to))
  const next = Math.min(LAST_MINUTE, ...blocks.filter((b) => b.from > from).map((b) => b.from))
  return { from, to: next - from >= SNAP ? Math.min(from + NEW_MINUTES, next) : Math.min(from + NEW_MINUTES, LAST_MINUTE) }
}

/** Con el botón de añadir: desde la próxima media hora libre (hoy) o desde las 17:00 (otro día). */
export function nextFree(now: number | null, blocks: readonly { from: number; to: number }[]): { from: number; to: number } {
  let from = now === null ? 17 * 60 : Math.ceil(now / 30) * 30
  for (const b of [...blocks].sort((x, y) => x.from - y.from)) if (b.from < from + 30 && b.to > from) from = b.to
  return tapped(Math.min(from, DAY_MINUTES - 30), blocks)
}

/** Las horas que se ven en Hoy como mucho: lo siguiente, sin llenar la pantalla. */
export const PEEK_HOURS = 6

/**
 * El trozo del día que se enseña en Hoy: desde lo que está en marcha o viene ahora, `PEEK_HOURS` como mucho. `later`
 * dice cuántos quedan fuera por abajo; null si ya ha pasado todo.
 */
export function peek(blocks: readonly { from: number; to: number }[], now: number): { from: number; to: number; later: number } | null {
  const ahead = blocks.filter((b) => b.to > now)
  if (!ahead.length) return null
  const from = Math.floor(Math.min(...ahead.map((b) => b.from)) / 60) * 60
  const end = Math.ceil(Math.max(...ahead.map((b) => Math.max(b.to, b.from + MIN_SHOWN))) / 60) * 60
  const to = Math.min(DAY_MINUTES, end, from + PEEK_HOURS * 60)
  return { from, to, later: ahead.filter((b) => b.from >= to).length }
}
