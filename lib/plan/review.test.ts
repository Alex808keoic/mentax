import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import type { DayLog, WeekReview } from '../model'
import { currentWeekGoals, localPatterns, paceOf, reviewWeekFor, splitGoals, timeLeft } from './review'
import { parseDayKey } from '../dates'

const review = (weekStart: string, committed: boolean, goals: string[] = []): WeekReview => ({
  weekStart,
  selfText: '',
  stats: { pct: null, streak: 0, days: [], goalsDone: 0, goalsTotal: 0 },
  nextText: '',
  nextGoals: goals.map((text, i) => ({ id: `g${i}`, text, done: false })),
  ...(committed ? { committedAt: 1 } : {}),
  createdAt: 1,
  updatedAt: 1,
})

describe('el repaso del domingo', () => {
  it('el domingo toca la semana que acaba; el lunes, la anterior si se olvidó; otro día, nada', () => {
    assert.equal(reviewWeekFor('2026-12-06', []), '2026-11-30')
    assert.equal(reviewWeekFor('2026-12-07', []), '2026-11-30')
    assert.equal(reviewWeekFor('2026-12-08', []), null)
    assert.equal(reviewWeekFor('2026-12-07', [], '2026-12-07'), null)
    assert.equal(reviewWeekFor('2026-12-06', [], '2026-12-06'), null)
    assert.equal(reviewWeekFor('2026-12-07', [], '2026-12-05'), '2026-11-30')
    assert.equal(reviewWeekFor('2026-12-07', [review('2026-11-30', true)]), null)
    assert.equal(reviewWeekFor('2026-12-06', [review('2026-11-30', false)]), '2026-11-30')
  })

  it('los objetivos de esta semana salen del compromiso del domingo anterior', () => {
    const reviews = [review('2026-11-30', true, ['Entrenar 3 días'])]
    assert.deepEqual(currentWeekGoals('2026-12-09', reviews).map((g) => g.text), ['Entrenar 3 días'])
    assert.deepEqual(currentWeekGoals('2026-12-03', reviews), [])
  })

  it('sin IA, separa los objetivos que escribes', () => {
    assert.deepEqual(splitGoals('Entrenar 3 días, acostarme antes de las 12 entre semana y hacer 3 test del carnet.'), ['Entrenar 3 días', 'Acostarme antes de las 12 entre semana', 'Hacer 3 test del carnet'])
    assert.deepEqual(splitGoals('- leer\n- correr'), ['Leer', 'Correr'])
  })

  it('cuánto queda para la fecha', () => {
    assert.equal(timeLeft('2027-02-15', '2026-12-06'), 'quedan 10 semanas')
    assert.equal(timeLeft('2026-12-10', '2026-12-06'), 'quedan 4 días')
    assert.equal(timeLeft('2026-12-06', '2026-12-06'), 'es hoy')
    assert.equal(timeLeft('2026-12-01', '2026-12-06'), 'se pasó la fecha')
  })

  it('el ritmo de un objetivo con cifra', () => {
    const createdAt = parseDayKey('2026-12-01').getTime()
    const base = { kind: 'count' as const, target: 4, due: '2027-01-31', createdAt }
    assert.equal(paceOf({ ...base, current: 0 }, '2027-01-20'), 'behind')
    assert.equal(paceOf({ ...base, current: 3 }, '2027-01-01'), 'ahead')
    assert.equal(paceOf({ ...base, current: 1 }, '2026-12-20'), 'on')
    assert.equal(paceOf({ kind: 'date', createdAt }, '2026-12-20'), 'none')
  })

  it('patrones con los números: hace falta suficiente historia', () => {
    const logs: DayLog[] = []
    for (let d = 0; d < 28; d++) {
      const date = new Date(2026, 10, 2 + d)
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
      const monday = date.getDay() === 1
      logs.push({ date: key, total: 4, done: monday ? 1 : 3, proposed: true, updatedAt: 1 })
    }
    const patterns = localPatterns(logs)
    assert.match(patterns[0], /lunes/)
    assert.deepEqual(localPatterns(logs.slice(0, 5)), [])
  })
})
