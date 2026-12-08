import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { addDays } from '../dates'
import { formatHours, logScreenHours, screenStateFor, screenTaskTitle, startLimit, type ScreenState } from './screen'

const D = '2026-12-01'

describe('el tiempo de móvil', () => {
  it('empieza una hora por debajo de lo que usas, sin pasar de la meta', () => {
    assert.equal(startLimit('6', 2), 5)
    assert.equal(startLimit('2', 2), 2)
    assert.equal(startLimit('8', 1), 6)
    assert.equal(startLimit(undefined, 3), 3)
  })

  it('tras 3 días cumpliendo baja 30 minutos, y vuelve a contar desde cero', () => {
    let s: ScreenState = screenStateFor(null, '6', 2)
    const changes: (string | null)[] = []
    for (let i = 0; i < 6; i++) {
      const r = logScreenHours(s, addDays(D, i), 4)
      s = r.state
      changes.push(r.change)
    }
    assert.deepEqual(changes, [null, null, 'down', null, null, 'down'])
    assert.equal(s.limit, 4)
  })

  it('si cuesta dos días seguidos, sube 30 minutos, pero nunca por encima del inicio', () => {
    let s: ScreenState = { ...screenStateFor(null, '6', 2), limit: 3 }
    s = logScreenHours(s, D, 4).state
    const r = logScreenHours(s, addDays(D, 1), 5)
    assert.equal(r.change, 'up')
    assert.equal(r.state.limit, 3.5)
    assert.equal(r.met, false)
  })

  it('nunca baja de tu meta', () => {
    let s: ScreenState = { ...screenStateFor(null, '4', 2), limit: 2 }
    for (let i = 0; i < 5; i++) s = logScreenHours(s, addDays(D, i), 1).state
    assert.equal(s.limit, 2)
  })

  it('las horas se leen bien', () => {
    assert.equal(formatHours(2), '2 h')
    assert.equal(formatHours(2.5), '2 h 30 min')
    assert.equal(formatHours(0.75), '45 min')
    assert.equal(screenTaskTitle(4.5), 'Menos de 4 h 30 min de móvil hoy')
  })
})
