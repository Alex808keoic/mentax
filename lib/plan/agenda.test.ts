import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { habitRates, pastPromises, weekAgenda } from './agenda'
import { completionId } from './schedule'
import type { StudyState } from './study'
import type { Task, WeekReview } from '../model'

const MONDAY = '2027-01-11'
const week = [true, false, true, false, false, false, false]

describe('lo que viene y lo que se cumple', () => {
  it('la agenda de la semana: exámenes por fecha y lo que se repite', () => {
    const study = { subjects: [], items: [{ id: 'b', kind: 'homework', subject: 'Mates', due: '2027-01-14', createdAt: 0 }, { id: 'a', kind: 'exam', subject: 'Historia', due: '2027-01-12', createdAt: 0 }, { id: 'c', kind: 'exam', subject: 'Física', due: '2027-01-20', createdAt: 0 }] } as unknown as StudyState
    const lines = weekAgenda(MONDAY, study, [{ id: 's', title: 'Baloncesto', from: 1080, to: 1200, days: week }])
    assert.equal(lines.length, 3)
    assert.match(lines[0], /^Examen de Historia, el martes$/i)
    assert.match(lines[1], /^Deberes de Mates, el jueves$/i)
    assert.match(lines[2], /Baloncesto, de 18:00 a 20:00: lunes, miércoles/i)
    assert.deepEqual(weekAgenda(MONDAY, null, []), [])
  })

  it('cuenta los compromisos de otras semanas, no los de esta', () => {
    const r = (weekStart: string, goals: [string, boolean][]) => ({ weekStart, committedAt: 1, nextGoals: goals.map(([text, done], i) => ({ id: `${i}`, text, done })) }) as unknown as WeekReview
    const p = pastPromises([r('2026-12-28', [['Leer', true], ['Entrenar 3 días', false]]), r(MONDAY, [['Esta no cuenta', false]])], MONDAY)
    assert.deepEqual(p, { hechos: 1, de: 2, sinHacer: ['Entrenar 3 días'] })
  })

  it('cuánto cumple de su rutina', () => {
    const t = { id: 't', title: 'Leer', desc: '', moment: 'night', days: [true, true, true, true, true, true, true], origin: 'mine', createdAt: 0, updatedAt: 0 } as Task
    const done = ['2027-01-10', '2027-01-11'].map((date) => ({ id: completionId('t', date), date, taskId: 't', at: 0 }))
    assert.deepEqual(habitRates([t], done as never, MONDAY), [{ tarea: 'Leer', hechas: 2, de: 28 }])
  })
})
