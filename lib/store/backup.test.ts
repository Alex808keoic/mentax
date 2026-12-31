import 'fake-indexeddb/auto'
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { db } from './db'
import { parseBackup } from './backup'
import { exportAll, restoreBackup } from './legacy'
import { sanitizeActiveBox, sanitizeBusy, sanitizeNight, sanitizePlan, sanitizeRows } from './sanitize'

const me = { key: 'me', value: { name: 'Ana', age: 16, wake: '07:30', sleep: '23:30', areas: ['health'], directness: 4, createdAt: 1, updatedAt: 1 } }
const night = (date: string, text: unknown) => ({ date, text, minutes: 5, chat: [], createdAt: 1, updatedAt: 1 })
const file = (tables: Record<string, unknown[]>, extra: Record<string, unknown> = {}) => JSON.stringify({ app: 'mentax', version: 'fase-5', exportedAt: '2026-12-11T10:00:00Z', tables, ...extra })

describe('datos rotos y copias (auditoría 2026-12, D-1 y U-1)', () => {
  it('una noche rota se arregla o se descarta, nunca llega rota a la pantalla', () => {
    assert.equal(sanitizeNight(night('no-es-fecha', 'x')), null)
    const fixed = sanitizeNight({ date: '2026-12-10', text: null, minutes: 7, chat: null, reply: { mensaje: null, frase: 42 } })
    assert.deepEqual([fixed?.text, fixed?.minutes, fixed?.chat, fixed?.reply], ['', 5, [], undefined])
    assert.equal(sanitizeRows('days', [{ date: '2026-12-10', total: -3, done: 99 }]).length, 1)
    assert.deepEqual(sanitizeRows<{ done: number; total: number }>('days', [{ date: '2026-12-10', total: 2, done: 99 }])[0], { date: '2026-12-10', total: 2, done: 2, proposed: false, updatedAt: 0 })
  })

  it('una caja, un plan o un horario rotos se arreglan o se descartan', () => {
    const box = { id: 'b', date: '2027-01-11', source: 'study', refId: 'h', title: 'Mates', minutes: 25, spent: 30, result: 'done', mode: 'soft', goal: '', startedAt: 1, endedAt: 2 }
    assert.equal(sanitizeRows('boxes', [box, { ...box, date: 'ayer' }, { ...box, refId: 3 }, null]).length, 1)
    assert.deepEqual(sanitizeRows<{ spent: number; result: string }>('boxes', [{ ...box, spent: 'x', result: '?' }]).map((b) => [b.spent, b.result]), [[25, 'missing']])
    assert.equal(sanitizeActiveBox({ ...box, elapsed: -4, runningSince: 'x' })?.elapsed, 0)
    assert.equal(sanitizeActiveBox(undefined), null)
    assert.equal(sanitizePlan({ date: '2027-01-11', from: 1020, to: 1200, items: [{ id: 'p', refId: 'h', start: 1020, minutes: 30 }, { id: 'q' }] })?.items.length, 1)
    assert.equal(sanitizePlan({ date: '2027-01-11', items: [] }), null)
    assert.equal(sanitizeBusy([{ id: 'b', title: 'Inglés', from: 1080, to: 1140, days: null }, { id: 'c', title: 'Al revés', from: 1200, to: 1100 }, 7]).length, 1)
    assert.deepEqual(sanitizeBusy('x'), [])
  })

  it('una copia de antes de las cajas de tiempo se recupera igual, y la caja en marcha no viaja', async () => {
    const parsed = parseBackup(file({ settings: [me, { key: 'activeBox', value: { id: 'x' } }] }))
    if ('error' in parsed) throw new Error(parsed.error)
    assert.deepEqual(parsed.tables.boxes, [])
    assert.ok(!parsed.tables.settings.some((s) => (s as { key: string }).key === 'activeBox'))
    await restoreBackup(parsed)
    assert.equal(await db.boxes.count(), 0)
  })

  it('solo acepta copias del nuevo Mentax, con perfil', () => {
    assert.ok('error' in parseBackup('no es json'))
    assert.ok('error' in parseBackup(JSON.stringify({ app: 'finax', version: 'fase-5', tables: {} })))
    assert.match((parseBackup(JSON.stringify({ app: 'mentax', version: 'anterior', tables: {} })) as { error: string }).error, /anterior/)
    assert.ok('error' in parseBackup(file({ settings: [] })))
    const ok = parseBackup(file({ settings: [me, { key: 'ecosystem', value: { x: 1 } }], nights: [night('2026-12-10', 'Hola'), night('mal', 'x')] }))
    assert.ok(!('error' in ok))
    if ('error' in ok) return
    assert.equal(ok.nights, 1)
    assert.equal(ok.skipped, 1)
    assert.ok(!ok.tables.settings.some((s) => (s as { key: string }).key === 'ecosystem'))
  })

  it('recuperar reemplaza lo del móvil, conserva lo compartido con AXIS y es igual a lo exportado', async () => {
    await db.settings.put({ key: 'ecosystem', value: { metrics: [] } })
    await db.nights.put(night('2026-01-01', 'Lo que había antes') as never)
    const parsed = parseBackup(file({ settings: [me], nights: [night('2026-12-10', 'Copia 😀 ñ')], tasks: [], completions: [], days: [], objectives: [], reviews: [], cookies: [] }))
    if ('error' in parsed) throw new Error(parsed.error)
    await restoreBackup(parsed)
    assert.deepEqual((await db.nights.toArray()).map((n) => n.text), ['Copia 😀 ñ'])
    assert.ok(await db.settings.get('ecosystem'))
    const again = parseBackup(await exportAll())
    assert.ok(!('error' in again) && again.nights === 1)
  })
})
