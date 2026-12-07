/**
 * Lee de la nube lo que Axthletics y Finax han compartido esta semana (D-028 de AXIS) y lo guarda en el móvil.
 * Solo con la sesión de AXIS iniciada; si falla, se queda lo último leído.
 */
import { addDays, dayKey } from '../dates'
import type { Links } from '../plan/links'
import { db, refreshDay } from '../store/db'
import { ecosystemClient } from './client'
import { validateSnapshot } from './contract'

export const LINKS_KEY = 'links'

const mondayOf = (date: string): string => {
  const d = new Date(`${date}T12:00:00`)
  return addDays(date, -((d.getDay() + 6) % 7))
}

export async function pullLinks(today: string = dayKey()): Promise<void> {
  const supabase = await ecosystemClient()
  const weekStart = mondayOf(today)
  const { data, error } = await supabase.from('snapshots').select('app, week_start, payload').in('app', ['axthletics', 'finax']).eq('week_start', weekStart)
  if (error || !data) return
  const links: Links = { weekStart, updatedAt: Date.now() }
  for (const row of data as { app: string; payload: unknown }[]) {
    const checked = validateSnapshot(row.payload)
    if (!checked.ok) continue
    const s = checked.snapshot
    if (s.app === 'axthletics' && s.trainingDays) links.training = s.trainingDays
    if (s.app === 'finax' && s.movementDays) links.movements = s.movementDays
  }
  const before = (await db.settings.get(LINKS_KEY))?.value as Links | undefined
  const same = before && JSON.stringify({ ...before, updatedAt: 0 }) === JSON.stringify({ ...links, updatedAt: 0 })
  if (same) return
  await db.settings.put({ key: LINKS_KEY, value: links })
  await refreshDay(today)
}
