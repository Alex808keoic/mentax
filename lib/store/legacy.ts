/**
 * Los datos del Mentax anterior (base «mentax»: diario, reflexiones de Axis, objetivos, chat…). El nuevo Mentax
 * no los usa. Desde Ajustes se pueden descargar (copia en JSON) y, si la persona lo confirma, borrar.
 * También la copia de tus datos del nuevo Mentax.
 */
import Dexie from 'dexie'
import { db } from './db'
import { BACKUP_TABLES, type ParsedBackup } from './backup'

export const LEGACY_DB = 'mentax'

/** Si en este dispositivo quedan datos del Mentax anterior. */
export async function hasLegacyData(): Promise<boolean> {
  try {
    if (!(await Dexie.exists(LEGACY_DB))) return false
    const old = new Dexie(LEGACY_DB)
    await old.open()
    try {
      const counts = await Promise.all(old.tables.map((t) => t.count()))
      return counts.some((n) => n > 0)
    } finally {
      old.close()
    }
  } catch {
    return false
  }
}

async function dumpDatabase(name: string): Promise<Record<string, unknown[]>> {
  const source = new Dexie(name)
  await source.open()
  try {
    const out: Record<string, unknown[]> = {}
    for (const t of source.tables) out[t.name] = await t.toArray()
    return out
  } finally {
    source.close()
  }
}

/** Todo lo del Mentax anterior, como JSON. */
export async function exportLegacy(): Promise<string> {
  const tables = await dumpDatabase(LEGACY_DB)
  return JSON.stringify({ app: 'mentax', version: 'anterior', exportedAt: new Date().toISOString(), tables }, null, 2)
}

/** Borra para siempre los datos del Mentax anterior de este dispositivo. */
export async function deleteLegacy(): Promise<void> {
  await Dexie.delete(LEGACY_DB)
}

/** Todo lo del nuevo Mentax, como JSON (tu copia). */
export async function exportAll(): Promise<string> {
  const tables: Record<string, unknown[]> = {}
  for (const t of db.tables) tables[t.name] = await t.toArray()
  return JSON.stringify({ app: 'mentax', version: 'fase-5', exportedAt: new Date().toISOString(), tables }, null, 2)
}

/** Descarga un texto como archivo en el navegador. */
export function downloadText(filename: string, content: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

/**
 * Reemplaza lo de este móvil por una copia ya validada (`parseBackup`). En una transacción: o entra todo o
 * nada. Lo compartido con AXIS (ajuste «ecosystem») se queda como estaba en este móvil.
 */
export async function restoreBackup(backup: ParsedBackup): Promise<void> {
  const tables = BACKUP_TABLES.map((name) => db.table(name))
  await db.transaction('rw', tables, async () => {
    const keepEcosystem = await db.settings.get('ecosystem')
    for (const name of BACKUP_TABLES) {
      const table = db.table(name)
      await table.clear()
      if (backup.tables[name].length) await table.bulkPut(backup.tables[name])
    }
    if (keepEcosystem) await db.settings.put(keepEcosystem)
  })
}
