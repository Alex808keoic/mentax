/**
 * Recuperar una copia de Mentax (la de «Descargar mis datos») en este móvil (auditoría 2026-12, U-1).
 * Se valida entera antes de tocar nada; cada registro pasa por el validador; reemplaza lo de este móvil en una
 * sola transacción (si falla a medias, no se cambia nada). Lo compartido con AXIS se queda como estaba aquí.
 */
import { sanitizeRows } from './sanitize'

/** Tablas que viajan en la copia, en el orden de la base. */
export const BACKUP_TABLES = ['settings', 'tasks', 'completions', 'days', 'nights', 'objectives', 'reviews', 'cookies', 'boxes'] as const

/** Ajustes propios de este dispositivo que no se traen de la copia. */
const LOCAL_ONLY_SETTINGS = new Set(['ecosystem', 'activeBox'])

export interface ParsedBackup {
  tables: Record<(typeof BACKUP_TABLES)[number], unknown[]>
  exportedAt: string | null
  nights: number
  objectives: number
  /** Registros que no se pueden usar y se dejarán fuera. */
  skipped: number
}

/** Lee el archivo: una copia del nuevo Mentax o un mensaje que explica por qué no. */
export function parseBackup(json: string): ParsedBackup | { error: string } {
  let raw: unknown
  try {
    raw = JSON.parse(json)
  } catch {
    return { error: 'El archivo no es una copia válida (no se puede leer).' }
  }
  if (typeof raw !== 'object' || raw === null) return { error: 'El archivo no es una copia válida.' }
  const { app, version, tables, exportedAt } = raw as Record<string, unknown>
  if (app !== 'mentax') return { error: 'Este archivo no es una copia de Mentax.' }
  if (version === 'anterior') return { error: 'Es una copia del Mentax anterior: el nuevo Mentax no la usa.' }
  if (version !== 'fase-5' || typeof tables !== 'object' || tables === null) return { error: 'Esta copia es de otra versión de Mentax y no se puede recuperar aquí.' }
  const source = tables as Record<string, unknown>
  const out = {} as ParsedBackup['tables']
  let skipped = 0
  for (const name of BACKUP_TABLES) {
    const rows = Array.isArray(source[name]) ? (source[name] as unknown[]) : []
    const clean = sanitizeRows<unknown>(name, rows).filter((r) => name !== 'settings' || !LOCAL_ONLY_SETTINGS.has((r as { key: string }).key))
    skipped += rows.length - sanitizeRows<unknown>(name, rows).length
    out[name] = clean
  }
  if (!out.settings.some((s) => (s as { key: string }).key === 'me')) return { error: 'La copia no tiene tu perfil: no se puede recuperar.' }
  return { tables: out, exportedAt: typeof exportedAt === 'string' ? exportedAt : null, nights: out.nights.length, objectives: out.objectives.length, skipped }
}

