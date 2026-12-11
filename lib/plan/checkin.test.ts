import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { checkinSub, needsCheck, nextCheckin } from './checkin'
import type { Objective } from '../model'

const DAY = 86_400_000
const NOW = new Date(2026, 11, 10, 12).getTime()
const TODAY = '2026-12-10'
const obj = (id: string, horizon: Objective['horizon'], daysAgo: number, extra: Partial<Objective> = {}): Objective => ({
  id, title: id, horizon, kind: 'date', status: 'active', createdAt: NOW - daysAgo * DAY, updatedAt: NOW, ...extra,
})

describe('¿has completado esta misión?', () => {
  it('pregunta cada 2 semanas, cada mes o cada 3 meses según el plazo', () => {
    assert.equal(needsCheck(obj('a', 'short', 13), TODAY, NOW), false)
    assert.equal(needsCheck(obj('a', 'short', 14), TODAY, NOW), true)
    assert.equal(needsCheck(obj('b', 'medium', 20), TODAY, NOW), false)
    assert.equal(needsCheck(obj('b', 'medium', 30), TODAY, NOW), true)
    assert.equal(needsCheck(obj('c', 'long', 60), TODAY, NOW), false)
    assert.equal(needsCheck(obj('c', 'long', 90), TODAY, NOW), true)
  })

  it('cuenta desde la última vez que se preguntó, y no pregunta por los ya conseguidos', () => {
    assert.equal(needsCheck(obj('a', 'short', 40, { checkedAt: NOW - 3 * DAY }), TODAY, NOW), false)
    assert.equal(needsCheck(obj('a', 'short', 40, { status: 'done' }), TODAY, NOW), false)
  })

  it('si la fecha ha pasado, pregunta enseguida (una vez)', () => {
    assert.equal(needsCheck(obj('a', 'long', 5, { due: '2026-12-08' }), TODAY, NOW), true)
    assert.equal(needsCheck(obj('a', 'long', 5, { due: '2026-12-08', checkedAt: NOW - DAY }), TODAY, NOW), false)
    assert.equal(needsCheck(obj('a', 'long', 5, { due: '2026-12-20' }), TODAY, NOW), false)
  })

  it('una pregunta al día: primero la fecha pasada, luego el plazo más corto', () => {
    const list = [obj('largo', 'long', 100), obj('corto', 'short', 20), obj('fecha', 'medium', 20, { due: '2026-12-01' })]
    assert.equal(nextCheckin(list, TODAY, NOW)?.id, 'fecha')
    assert.equal(nextCheckin(list.slice(0, 2), TODAY, NOW)?.id, 'corto')
    assert.equal(nextCheckin(list, TODAY, NOW, TODAY), null)
    assert.equal(nextCheckin([obj('nuevo', 'short', 2)], TODAY, NOW), null)
  })

  it('explica desde cuándo', () => {
    assert.equal(checkinSub(obj('a', 'short', 14), TODAY, NOW), 'Lo apuntaste hace 2 semanas')
    assert.equal(checkinSub(obj('a', 'medium', 60, { checkedAt: NOW - 31 * DAY }), TODAY, NOW), 'Te pregunté hace un mes')
    assert.equal(checkinSub(obj('a', 'long', 95), TODAY, NOW), 'Lo apuntaste hace 3 meses')
    assert.equal(checkinSub(obj('a', 'long', 5, { due: '2026-12-08' }), TODAY, NOW), 'Su fecha ya ha pasado')
  })
})
