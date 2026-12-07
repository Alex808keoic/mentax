import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { extraFor, linkedTasksOn, withoutCovered, type Links } from './links'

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

  it('no se repite lo que ya cubre la otra app; lo tuyo se queda', () => {
    const base = { title: 'x', desc: '', days: [], createdAt: 0, updatedAt: 0, moment: 'night' as const }
    const tasks = [
      { ...base, id: 'gastos', origin: 'mentax' as const, templateId: 'money-expenses', area: 'money' as const },
      { ...base, id: 'cardio', origin: 'mentax' as const, templateId: 'sport-walk', area: 'sport' as const, once: '2026-12-07' },
      { ...base, id: 'estirar', origin: 'mentax' as const, templateId: 'sport-stretch', area: 'sport' as const },
      { ...base, id: 'mia', origin: 'mine' as const, templateId: 'money-expenses' },
    ]
    assert.deepEqual(withoutCovered(tasks, links, '2026-12-07').map((t) => t.id), ['estirar', 'mia'])
    assert.deepEqual(withoutCovered(tasks, links, '2026-12-08').map((t) => t.id), ['cardio', 'estirar', 'mia'])
    assert.equal(withoutCovered(tasks, null, '2026-12-07').length, 4)
  })

  it('cuentan para el % del día junto a la reflexión', () => {
    assert.deepEqual(extraFor('2026-12-07', false, links), { total: 3, done: 2 })
    assert.deepEqual(extraFor('2026-12-08', true, links), { total: 2, done: 1 })
    assert.deepEqual(extraFor('2026-12-08', true, null), { total: 1, done: 1 })
  })
})
