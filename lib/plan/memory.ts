/**
 * La memoria de Mentax: lo importante que cuentas en tus noches (personas, fechas, lo que te preocupa, lo que te
 * gusta…) y cómo hablas. La IA la actualiza después de cada noche y la lee en todo lo que hace, así no se le
 * olvida lo de hace semanas. La ves y la borras en «Tú».
 *
 * Funciones puras. Se guarda en ajustes como `memory` (en este móvil y en tu copia en la nube; nunca en AXIS).
 */
import type { DayKey } from '../model'
import { whenTold } from './recall'

export const MEMORY_KINDS = ['persona', 'fecha', 'preocupacion', 'gusto', 'dato'] as const
export type MemoryKind = (typeof MEMORY_KINDS)[number]

export const MEMORY_KIND_LABEL: Record<MemoryKind, string> = {
  persona: 'Personas',
  fecha: 'Fechas',
  preocupacion: 'Lo que te preocupa',
  gusto: 'Lo que te gusta',
  dato: 'Sobre ti',
}

/** Como mucho, tantas cosas: si hay más, se van las más antiguas. */
export const MAX_MEMORY = 30
const MAX_TEXT = 140

export interface MemoryItem {
  id: string
  kind: MemoryKind
  text: string
  /** Día en que lo contó (o en que se actualizó). */
  since: DayKey
}

export interface Memory {
  items: MemoryItem[]
  /** Cómo escribe y habla la persona, en una frase. */
  style?: string
  updatedAt: number
}

export const EMPTY_MEMORY: Memory = { items: [], updatedAt: 0 }

/** Lo que propone la IA tras una noche: qué añadir, qué cambiar, qué quitar y cómo habla. */
export interface MemoryUpdate {
  nuevos: { tipo: MemoryKind; texto: string }[]
  cambiar: { id: string; texto: string }[]
  quitar: string[]
  estilo: string | null
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ñ ]/g, '').replace(/\s+/g, ' ').trim()

function nextId(items: readonly MemoryItem[]): string {
  const max = items.reduce((m, i) => Math.max(m, Number(i.id.replace(/\D/g, '')) || 0), 0)
  return `m${max + 1}`
}

/** Aplica lo que propone la IA: sin duplicados, textos cortos y como mucho MAX_MEMORY cosas. */
export function applyMemoryUpdate(memory: Memory, update: MemoryUpdate, date: DayKey, now = Date.now()): Memory {
  const remove = new Set(update.quitar)
  let items = memory.items.filter((i) => !remove.has(i.id))
  for (const c of update.cambiar) {
    const text = c.texto.trim().slice(0, MAX_TEXT)
    if (text) items = items.map((i) => (i.id === c.id ? { ...i, text, since: date } : i))
  }
  for (const n of update.nuevos) {
    const text = n.texto.trim().slice(0, MAX_TEXT)
    if (!text || !MEMORY_KINDS.includes(n.tipo)) continue
    if (items.some((i) => norm(i.text) === norm(text))) continue
    items = [...items, { id: nextId(items), kind: n.tipo, text, since: date }]
  }
  // Si se pasa del máximo, se quedan las más recientes.
  if (items.length > MAX_MEMORY) items = [...items].sort((a, b) => (a.since < b.since ? 1 : a.since > b.since ? -1 : 0)).slice(0, MAX_MEMORY)
  const style = update.estilo?.trim().slice(0, 200) || memory.style
  return { items, ...(style ? { style } : {}), updatedAt: now }
}

/** La memoria en frases para la IA: «[persona] Su hermano se llama Pablo»; con `today`, también cuándo lo contó. */
export function memoryLines(memory: Memory | null | undefined, today?: DayKey): string[] {
  return (memory?.items ?? []).map((i) => `[${i.kind}] ${i.text}${today ? ` (lo contó ${whenTold(i.since, today)})` : ''}`)
}

/** Quita una cosa (desde «Tú»). */
export function forget(memory: Memory, id: string, now = Date.now()): Memory {
  return { ...memory, items: memory.items.filter((i) => i.id !== id), updatedAt: now }
}
