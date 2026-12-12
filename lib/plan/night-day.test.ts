import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { isLateNight, lateNightDate, reflectionDate } from './night-day'

const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m)
const started = new Date(2026, 10, 1).getTime()

describe('a qué día pertenece la reflexión', () => {
  it('antes de las 7 es la de anoche; desde las 7, la de hoy', () => {
    assert.equal(reflectionDate('2026-12-12', at(12, 6, 59)), '2026-12-11')
    assert.equal(reflectionDate('2026-12-12', at(12, 7)), '2026-12-12')
  })

  it('la de ayer se puede escribir hoy hasta que acabe el día, si no la escribiste', () => {
    assert.equal(lateNightDate('2026-12-12', new Set(), started, at(12, 9)), '2026-12-11')
    assert.equal(lateNightDate('2026-12-12', new Set(), started, at(12, 23, 59)), '2026-12-11')
    assert.equal(lateNightDate('2026-12-12', new Set(['2026-12-11']), started, at(12, 9)), null)
  })

  it('antes de las 7 no hace falta: la de ayer es la normal', () => {
    assert.equal(lateNightDate('2026-12-12', new Set(), started, at(12, 3)), null)
  })

  it('no ofrece la de un día en que aún no usabas Mentax', () => {
    assert.equal(lateNightDate('2026-12-12', new Set(), new Date(2026, 11, 12, 8).getTime(), at(12, 9)), null)
    assert.equal(lateNightDate('2026-12-12', new Set(), new Date(2026, 11, 11, 20).getTime(), at(12, 9)), '2026-12-11')
  })

  it('cruza meses y el 29 de febrero', () => {
    assert.equal(lateNightDate('2027-01-01', new Set(), started, new Date(2027, 0, 1, 10)), '2026-12-31')
    assert.equal(lateNightDate('2028-03-01', new Set(), started, new Date(2028, 2, 1, 10)), '2028-02-29')
  })

  it('sabe si se escribe a destiempo', () => {
    assert.equal(isLateNight('2026-12-11', at(12, 9)), true)
    assert.equal(isLateNight('2026-12-11', at(12, 3)), false)
    assert.equal(isLateNight('2026-12-12', at(12, 22)), false)
  })
})

describe('Mentax sabe que la de ayer se escribe a destiempo', async () => {
  const { nightPrompt } = await import('../ai/prompts')
  const base = { persona: { nombre: 'P', edad: 30, directo: 4, areas: [], levanta: '7', acuesta: '23' }, rutina: { hoy: [], semana: [], racha: 0, objetivos: [], semanaObjetivos: [] }, diaSemana: 'jueves', texto: 'x', minutos: 5 as const, anteriores: [] }
  it('lo dice en el prompt solo si es tarde', () => {
    assert.match(nightPrompt({ ...base, tarde: true }).user, /al día siguiente: habla del jueves/)
    assert.match(nightPrompt(base).user, /^Hoy es jueves\./)
  })
})
