import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import type { Completion, DayLog, Task } from '../model'
import { dayCounts, dayProgress, daysText, isOn, nextDayOn, streak, tasksOn, weekdayIndex } from './schedule'

const SUNDAY = '2026-12-06'
const MONDAY = '2026-12-07'
const all = [true, true, true, true, true, true, true]
const weekdays = [true, true, true, true, true, false, false]

function task(id: string, patch: Partial<Task> = {}): Task {
  return { id, title: id, desc: '', moment: 'afternoon', days: all, origin: 'mine', createdAt: 1, updatedAt: 1, ...patch }
}

const log = (date: string, done: number, total: number): DayLog => ({ date, done, total, proposed: true, updatedAt: 1 })

describe('el plan del día', () => {
  it('lunes es 0 y domingo 6', () => {
    assert.equal(weekdayIndex(MONDAY), 0)
    assert.equal(weekdayIndex(SUNDAY), 6)
  })

  it('una tarea sale los días elegidos; «solo hoy», solo ese día', () => {
    assert.equal(isOn(task('a', { days: weekdays }), SUNDAY), false)
    assert.equal(isOn(task('a', { days: weekdays }), MONDAY), true)
    assert.equal(isOn(task('b', { once: SUNDAY }), SUNDAY), true)
    assert.equal(isOn(task('b', { once: SUNDAY }), MONDAY), false)
  })

  it('ordena por mañana, tarde y noche', () => {
    const list = tasksOn([task('n', { moment: 'night' }), task('m', { moment: 'morning' }), task('t')], SUNDAY)
    assert.deepEqual(list.map((t) => t.id), ['m', 't', 'n'])
  })

  it('el % cuenta la reflexión de la noche aparte', () => {
    const tasks = [task('a'), task('b'), task('c', { days: weekdays })]
    const done: Completion[] = [{ id: `a|${SUNDAY}`, taskId: 'a', date: SUNDAY, at: 1 }]
    assert.deepEqual(dayProgress(tasks, done, SUNDAY, { total: 1, done: 1 }), { done: 2, total: 3, pct: 67 })
    assert.equal(dayProgress([], [], SUNDAY).pct, null)
  })

  it('un día cuenta para la racha con la mitad hecha', () => {
    assert.equal(dayCounts(log(SUNDAY, 2, 4)), true)
    assert.equal(dayCounts(log(SUNDAY, 1, 4)), false)
    assert.equal(dayCounts(log(SUNDAY, 0, 0)), false)
  })

  it('racha: hoy suma si ya se cumplió; si no, no rompe hasta que acabe el día', () => {
    const logs = [log('2026-12-03', 3, 4), log('2026-12-04', 2, 4), log('2026-12-05', 4, 4)]
    assert.equal(streak([...logs, log(SUNDAY, 0, 4)], SUNDAY), 3)
    assert.equal(streak([...logs, log(SUNDAY, 3, 4)], SUNDAY), 4)
  })

  it('racha: un día sin abrir Mentax la rompe; un día sin plan ni suma ni rompe', () => {
    assert.equal(streak([log('2026-12-03', 4, 4), log('2026-12-05', 4, 4), log(SUNDAY, 4, 4)], SUNDAY), 2)
    assert.equal(streak([log('2026-12-03', 4, 4), log('2026-12-04', 0, 0), log('2026-12-05', 4, 4), log(SUNDAY, 4, 4)], SUNDAY), 3)
    assert.equal(streak([log('2026-12-05', 1, 4), log(SUNDAY, 4, 4)], SUNDAY), 1)
  })

  it('cómo se dicen los días', () => {
    assert.equal(daysText(all), 'Cada día')
    assert.equal(daysText(weekdays), 'Entre semana')
    assert.equal(daysText([false, false, false, false, false, true, true]), 'Fines de semana')
    assert.equal(daysText([true, false, true, false, true, false, false]), 'L, X, V')
    assert.equal(daysText(all, SUNDAY), 'Solo hoy')
  })

  it('el siguiente día en que toca', () => {
    assert.equal(nextDayOn(task('a', { days: weekdays }), SUNDAY), MONDAY)
    assert.equal(nextDayOn(task('a', { once: SUNDAY }), SUNDAY), null)
  })
})
