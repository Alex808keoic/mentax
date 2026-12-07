import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { extraFor, linkedTasksOn, type Links } from './links'

const links: Links = {
  weekStart: '2026-12-07',
  training: [
    { date: '2026-12-07', title: 'Torso · fuerza', done: true },
    { date: '2026-12-08', title: null, done: false },
  ],
  movements: ['2026-12-07'],
  updatedAt: 0,
}

describe('lo que llega de Axthletics y Finax', () => {
  it('el entreno del día y apuntar los gastos, marcados según la otra app', () => {
    const today = linkedTasksOn(links, '2026-12-07')
    assert.deepEqual(today.map((t) => [t.title, t.done]), [['Entrenar: Torso · fuerza', true], ['Apuntar en Finax lo que has gastado hoy', true]])
    const rest = linkedTasksOn(links, '2026-12-08')
    assert.deepEqual(rest.map((t) => [t.id, t.done]), [['link:finax', false]])
  })

  it('nada de otra semana ni sin datos', () => {
    assert.deepEqual(linkedTasksOn(links, '2026-12-14'), [])
    assert.deepEqual(linkedTasksOn(null, '2026-12-07'), [])
    assert.deepEqual(linkedTasksOn({ weekStart: '2026-12-07', updatedAt: 0 }, '2026-12-07'), [])
  })

  it('cuentan para el % del día junto a la reflexión', () => {
    assert.deepEqual(extraFor('2026-12-07', false, links), { total: 3, done: 2 })
    assert.deepEqual(extraFor('2026-12-08', true, links), { total: 2, done: 1 })
    assert.deepEqual(extraFor('2026-12-08', true, null), { total: 1, done: 1 })
  })
})
