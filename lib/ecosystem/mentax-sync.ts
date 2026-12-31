/**
 * Qué viaja en la copia en la nube de Mentax (`cloud-sync.ts`): todo lo del nuevo Mentax. Quién eres, tus
 * tareas y lo que haces cada día, tus noches con lo que contesta Mentax, tus objetivos, tus repasos, las
 * galletas, tus cajas de tiempo y lo que Mentax ve de ti.
 *
 * Al aplicar lo que llega se escribe en Dexie, así que las pantallas con `useLiveQuery` se actualizan solas.
 * Lo que llegue de tablas del Mentax anterior (otros nombres) se ignora.
 */
import type { Table } from 'dexie'
import { db } from '../store/db'
import type { RemoteChange, SyncAdapter } from './cloud-sync'
import { SANITIZERS } from '../store/sanitize'

const SYNCED_TABLES = ['settings', 'tasks', 'completions', 'days', 'nights', 'objectives', 'reviews', 'cookies', 'boxes'] as const

const table = (name: string) => db.table(name) as Table<Record<string, unknown>, string>

/** Ajustes que no viajan: lo que se comparte con AXIS se vuelve a confirmar en cada dispositivo, y la caja en marcha es del que la empezó. */
const LOCAL_SETTINGS = new Set(['ecosystem', 'activeBox'])

export const mentaxSyncAdapter: SyncAdapter = {
  app: 'mentax',
  stores: SYNCED_TABLES,
  async readAll(store) {
    const t = table(store)
    const keyPath = t.schema.primKey.keyPath as string
    const rows = await t.toArray()
    return rows.flatMap((value) => {
      const key = value[keyPath]
      if (typeof key !== 'string') return []
      if (store === 'settings' && LOCAL_SETTINGS.has(key)) return []
      return [{ key, value }]
    })
  },
  async apply(changes: readonly RemoteChange[]) {
    const known = changes.filter((c) => (SYNCED_TABLES as readonly string[]).includes(c.store) && !(c.store === 'settings' && LOCAL_SETTINGS.has(c.key)))
    if (!known.length) return
    const stores = [...new Set(known.map((c) => c.store))]
    await db.transaction('rw', stores.map(table), async () => {
      for (const change of known) {
        if (change.value === null) await table(change.store).delete(change.key)
        else {
          // Lo que llega de la nube se valida antes de guardarlo: un registro roto no entra (auditoría 2026-12, D-1).
          const clean = SANITIZERS[change.store] ? SANITIZERS[change.store](change.value) : change.value
          if (clean !== null) await table(change.store).put(clean as Record<string, unknown>)
        }
      }
    })
  },
}
