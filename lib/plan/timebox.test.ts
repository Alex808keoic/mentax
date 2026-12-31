import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import type { ActiveBox, TimeBox } from '../model'
import { TEMPLATES } from './proposals'
import { PUSHUPS_TEMPLATE } from './pushups'
import { boxClock, clockText, closeBox, extend, minutesInTitle, pause, resume, rhythmOf, rhythms, rhythmText, stepMinutes, studyTarget, suggestMinutes, taskTarget, unitOf, weekBoxes } from './timebox'
import type { StudyItem } from './study'

const MIN = 60_000
const T0 = Date.UTC(2027, 0, 11, 16)
const active = (over: Partial<ActiveBox> = {}): ActiveBox => ({ id: 'a', date: '2027-01-11', source: 'study', refId: 'h1', title: 'Mates', group: 'Mates', goal: '', minutes: 25, extra: 0, mode: 'soft', startedAt: T0, runningSince: T0, elapsed: 0, ...over })

let n = 0
const box = (over: Partial<TimeBox> = {}): TimeBox => {
  n += 1
  return { id: `b${n}`, date: '2027-01-11', source: 'study', refId: `h${n}`, title: 'Mates', group: 'Mates', goal: '', minutes: 25, mode: 'soft', spent: 25, result: 'done', startedAt: T0 + n * 60 * MIN, endedAt: T0 + n * 60 * MIN + 25 * MIN, ...over }
}

describe('el reloj de una caja', () => {
  it('sale de la hora de empezar, aunque el móvil haya estado bloqueado', () => {
    const c = boxClock(active(), T0 + 10 * MIN)
    assert.deepEqual([c.left, c.over, c.ended, Math.round(c.pct)], [15 * MIN, 0, false, 40])
  })

  it('la pausa no cuenta', () => {
    const paused = pause(active(), T0 + 5 * MIN)
    assert.equal(boxClock(paused, T0 + 60 * MIN).left, 20 * MIN)
    const again = resume(paused, T0 + 60 * MIN)
    assert.equal(boxClock(again, T0 + 65 * MIN).left, 15 * MIN)
    assert.equal(pause(paused, T0 + 90 * MIN), paused)
  })

  it('con aviso suave sigue contando de más; parando del todo, no', () => {
    const soft = boxClock(active(), T0 + 28 * MIN)
    assert.deepEqual([soft.ended, soft.over, soft.elapsed, soft.stale], [true, 3 * MIN, 28 * MIN, false])
    const hard = boxClock(active({ mode: 'hard' }), T0 + 300 * MIN)
    assert.deepEqual([hard.ended, hard.over, hard.elapsed, hard.stale], [true, 0, 25 * MIN, false])
  })

  it('si se quedó abierta horas, lo sabe', () => {
    assert.equal(boxClock(active(), T0 + 36 * MIN).stale, true)
  })

  it('«5 minutos más» cuenta desde ahora y no cambia lo que calculaste', () => {
    const more = extend(active(), T0 + 27 * MIN)
    assert.equal(boxClock(more, T0 + 27 * MIN).left, 5 * MIN)
    assert.equal(more.minutes, 25)
    assert.equal(boxClock(extend(active(), T0 + 10 * MIN), T0 + 10 * MIN).left, 20 * MIN)
  })

  it('si el reloj del móvil va hacia atrás, no hay tiempos negativos', () => {
    assert.equal(boxClock(active(), T0 - 60 * MIN).left, 25 * MIN)
  })

  it('al cerrarla guarda los minutos de verdad, como mínimo uno', () => {
    assert.equal(closeBox(active(), 'done', 22.4 * MIN, T0 + 23 * MIN).spent, 22)
    assert.equal(closeBox(active(), 'done', 4000, T0 + 4000).spent, 1)
  })

  it('textos y pasos', () => {
    assert.equal(clockText(25 * MIN), '25:00')
    assert.equal(clockText(59_400), '1:00')
    assert.equal(clockText(65_900, 'down'), '1:05')
    assert.deepEqual([stepMinutes(25, 1), stepMinutes(25, -1), stepMinutes(3, -1), stepMinutes(3, 1), stepMinutes(5, -1), stepMinutes(120, 1)], [30, 20, 3, 5, 5, 120])
  })
})

describe('qué lleva reloj', () => {
  it('lee los minutos del nombre', () => {
    assert.equal(minutesInTitle('25 minutos de estudio sin móvil'), 25)
    assert.equal(minutesInTitle('Recoger el cuarto 10 min'), 10)
    assert.equal(minutesInTitle('Leer media hora'), 30)
    assert.equal(minutesInTitle('Hacer la página 42'), null)
    assert.equal(minutesInTitle('Hacer 20 flexiones'), null)
  })

  it('lo tuyo y los objetivos sí; beber agua, los amigos, el descanso y las flexiones no', () => {
    const t = (over: object) => taskTarget({ id: 't', title: 'Algo', origin: 'mentax', ...over } as never)
    assert.ok(t({ origin: 'mine' }))
    assert.equal(t({ origin: 'goal', templateId: 'goal-20', title: '20 minutos para «Leer»' })?.minutes, 20)
    assert.ok(t({ templateId: 'home-room' }))
    for (const id of ['health-water', 'people-call', 'mind-breathe', 'sleep-read', 'habits-social', 'habits-games', PUSHUPS_TEMPLATE]) assert.equal(t({ templateId: id, origin: id === PUSHUPS_TEMPLATE ? 'mine' : 'mentax' }), null, id)
  })

  it('las propuestas con reloj existen en el banco', () => {
    const ids = new Set(TEMPLATES.map((x) => x.id))
    const boxable = TEMPLATES.filter((x) => taskTarget({ id: 't', title: x.normal, templateId: x.id, origin: 'mentax' }))
    assert.equal(boxable.length, 17)
    assert.ok(boxable.every((x) => ids.has(x.id)))
  })

  it('el examen toma los minutos de su reparto; el mismo día ya no hay repaso', () => {
    const exam: StudyItem = { id: 'e', kind: 'exam', subject: 'Historia', due: '2027-01-14', createdAt: 1, boxes: { minutes: 45, days: ['2027-01-12'] } }
    const t = studyTarget(exam, '2027-01-11', null)
    assert.deepEqual([t?.minutes, t?.group], [45, undefined])
    assert.equal(studyTarget(exam, '2027-01-14', null), null)
  })
})

describe('tu ritmo', () => {
  it('no dice nada con menos de 3 veces', () => {
    assert.deepEqual(rhythms([box(), box()]), [])
  })

  it('compara lo que calculaste con lo que llevó, y un día raro no lo cambia', () => {
    const r = rhythmOf([box({ spent: 40 }), box({ spent: 38 }), box({ spent: 110 }), box({ spent: 41 })], ' mates ')
    assert.deepEqual([r?.times, r?.diff, r?.usual], [4, 16, 41])
    assert.equal(rhythmText(r!), 'Unos 15 min más de lo que calculas · sueles tardar 41 min')
    assert.match(rhythmText({ diff: -9, usual: 15 }), /^Unos 10 min menos/)
    assert.match(rhythmText({ diff: 3, usual: 28 }), /^Lo calculas bien/)
  })

  it('varias cajas para los mismos deberes son una sola vez; lo que no se acabó no cuenta', () => {
    const list = [box({ refId: 'x', result: 'missing' }), box({ refId: 'x', minutes: 10, spent: 12 }), box({ refId: 'y', result: 'almost' })]
    assert.deepEqual(rhythms(list), [])
    assert.deepEqual(unitOf(list, list[1]), { planned: 25, spent: 37, boxes: 2 })
    const r = rhythmOf([...list, box(), box()], 'Mates')
    assert.equal(r?.times, 3)
  })

  it('la misma tarea otro día es otra vez', () => {
    const a = box({ source: 'task', refId: 'cuarto', date: '2027-01-11', result: 'missing' })
    const b = box({ source: 'task', refId: 'cuarto', date: '2027-01-12' })
    assert.equal(unitOf([a, b], b).boxes, 1)
  })

  it('propone lo que sueles tardar', () => {
    const history = [box({ spent: 40 }), box({ spent: 42 }), box({ spent: 41 })]
    const target = { source: 'study' as const, refId: 'z', title: 'Mates', group: 'Mates' }
    assert.equal(suggestMinutes(target, []), 30)
    assert.equal(suggestMinutes(target, history), 40)
    assert.equal(suggestMinutes({ ...target, minutes: 15 }, history), 15)
  })

  it('la semana cuenta cosas acabadas, no cajas ni horas', () => {
    assert.equal(weekBoxes([box()], '2027-01-18'), undefined)
    const w = weekBoxes([box({ refId: 'x', result: 'missing' }), box({ refId: 'x' }), box({ refId: 'y', result: 'almost' }), box(), box()], '2027-01-11')
    assert.deepEqual([w?.done, w?.total, w?.rhythm.length], [3, 4, 1])
  })
})
