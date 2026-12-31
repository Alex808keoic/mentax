import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import type { TimeBox } from '../model'
import { examDays, examDoneDays, examNow, examNowText, spreadBoxes, studyForDay, suggestedBoxes } from './exam-boxes'
import type { StudyItem } from './study'

const MON = '2027-01-11'
const TUE = '2027-01-12'
const WED = '2027-01-13'
const THU = '2027-01-14'
const FRI = '2027-01-15'
const exam = (days: string[], due = FRI): StudyItem => ({ id: 'e', kind: 'exam', subject: 'Historia', due, createdAt: 1, boxes: { minutes: 30, days } })
let n = 0
const done = (date: string, spent = 30): TimeBox => ({ id: `b${++n}`, date, source: 'study', refId: 'e', title: 'Historia', goal: '', minutes: 30, mode: 'soft', spent, result: 'done', startedAt: n, endedAt: n })

describe('un examen en cajas', () => {
  it('se reparte de hoy al día de antes, por igual y siempre con una el último', () => {
    assert.deepEqual(examDays(MON, FRI), [MON, TUE, WED, THU])
    assert.deepEqual(spreadBoxes([MON, TUE, WED, THU], 4), [MON, TUE, WED, THU])
    assert.deepEqual(spreadBoxes([MON, TUE, WED, THU], 2), [MON, THU])
    assert.deepEqual(spreadBoxes([MON, TUE, WED, THU], 1), [THU])
    assert.deepEqual(spreadBoxes([MON, TUE], 5), [MON, MON, TUE, TUE, TUE])
    assert.deepEqual(spreadBoxes([], 3), [])
    assert.deepEqual([suggestedBoxes(1), suggestedBoxes(3), suggestedBoxes(20)], [2, 3, 4])
  })

  it('para cualquier número de días y de cajas, reparte las que se piden y ningún día lleva dos de más', () => {
    for (let d = 1; d <= 30; d++) {
      const days = examDays(MON, new Date(Date.UTC(2027, 0, 11 + d)).toISOString().slice(0, 10))
      assert.equal(days.length, d)
      for (let c = 1; c <= 12; c++) {
        const out = spreadBoxes(days, c)
        const load = days.map((x) => out.filter((y) => y === x).length)
        assert.equal(out.length, c, `${c} en ${d}`)
        assert.ok(Math.max(...load) - Math.min(...load) <= 1, `${c} en ${d}`)
        assert.ok(load[d - 1] >= 1)
      }
    }
  })

  it('un día muy ocupado pasa su caja al de al lado', () => {
    assert.deepEqual(spreadBoxes([MON, TUE, WED, THU], 2, (d) => d === MON), [TUE, THU])
    // Si no hay dónde, se queda.
    assert.deepEqual(spreadBoxes([MON, TUE], 2, (d) => d === MON), [MON, TUE])
  })

  it('lo que no pudiste pasa solo a otro día', () => {
    const now = examNow(exam([MON, TUE, THU]), [], TUE)!
    assert.deepEqual([now.done, now.total, now.today, now.left], [0, 3, 1, [TUE, WED, THU]])
  })

  it('si haces de más, te quita la más próxima', () => {
    const now = examNow(exam([MON, TUE, THU]), [done(MON), done(MON)], TUE)!
    assert.deepEqual([now.done, now.today, now.left], [2, 0, [THU]])
    assert.equal(examNowText(now, TUE), '2 de 3 ratos · el próximo, el jueves')
  })

  it('hacer la de hoy la quita de hoy, y al acabar todas está completo', () => {
    const item = exam([MON, TUE])
    assert.equal(examNowText(examNow(item, [], MON)!, MON), '0 de 2 ratos · hoy, 30 min')
    assert.deepEqual(examNow(item, [done(MON)], MON)!.left, [TUE])
    assert.match(examNowText(examNow(item, [done(MON), done(MON)], MON)!, MON), /repaso completo/)
  })

  it('marcar «Repasé hoy» sin reloj vale como un rato, y no se cuenta dos veces', () => {
    const item = { ...exam([MON, TUE]), studied: [MON] }
    assert.deepEqual([examNow(item, [], MON)!.done, examNow(item, [], MON)!.left], [1, [TUE]])
    assert.equal(examNow(item, [done(MON)], MON)!.done, 1)
    assert.deepEqual(examDoneDays(item, [done(MON), done(MON)]), [MON, MON])
  })

  it('una caja de cinco minutos no cuenta como repaso', () => {
    assert.equal(examNow(exam([MON, TUE]), [done(MON, 5)], MON)!.done, 0)
  })

  it('si adelantan el examen, las cajas caben en los días que quedan', () => {
    const now = examNow(exam([MON, TUE, WED, THU], WED), [], MON)!
    assert.deepEqual(now.left, [MON, MON, TUE, TUE])
    assert.equal(examNow(exam([MON], MON), [], MON), null)
  })

  it('en Hoy, el examen repartido solo sale el día que toca', () => {
    const state = { items: [exam([MON, THU])] }
    assert.equal(studyForDay(state, MON, []).length, 1)
    assert.equal(studyForDay(state, TUE, [done(MON)]).length, 0)
    assert.equal(studyForDay(state, THU, [done(MON)]).length, 1)
    assert.equal(studyForDay(state, FRI, []).length, 1, 'el día del examen sale siempre')
    assert.equal(studyForDay({ items: [{ ...exam([]), boxes: undefined }] }, TUE, []).length, 1, 'sin repartir, cada día')
  })
})
