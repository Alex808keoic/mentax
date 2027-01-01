import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import type { BusySlot, DayPlan, Task, TimeBox } from '../model'
import { busyOn, defaultWindow, endOf, isHeavyDay, lateBy, layout, planCandidates, planRows, replan, takenBy, toClock, toMinutes, unplaced, withItems, withoutItem } from './dayplan'
import type { StudyItem, StudyState } from './study'

const WED = '2027-01-13'
const THU = '2027-01-14'
const at = toMinutes
const days = (...on: number[]) => Array.from({ length: 7 }, (_, i) => on.includes(i))
const basket: BusySlot = { id: 'b', title: 'Baloncesto', from: at('18:00'), to: at('20:15'), days: days(2) }
const task = (id: string, over: Partial<Task> = {}): Task => ({ id, title: id, desc: '', moment: 'afternoon', days: days(0, 1, 2, 3, 4, 5, 6), origin: 'mine', createdAt: 1, updatedAt: 1, ...over })
const hw = (id: string, due: string, over: Partial<StudyItem> = {}): StudyItem => ({ id, kind: 'homework', subject: 'Mates', due, createdAt: 1, ...over })
const study = (...items: StudyItem[]): StudyState => ({ items })
const ctx = (over: object = {}) => ({ today: WED, tasks: [] as Task[], completions: [], study: null as StudyState | null, boxes: [] as TimeBox[], ...over })

describe('el plan de la tarde', () => {
  it('horas de ida y vuelta', () => {
    assert.equal(toClock(at('17:05')), '17:05')
    assert.equal(toClock(1470), '00:30')
  })

  it('propone de ahora a las 20:30, y respeta la hora de dormir', () => {
    assert.deepEqual(defaultWindow(at('16:58'), '23:30'), { from: at('17:00'), to: at('20:30') })
    assert.deepEqual(defaultWindow(at('17:00'), '21:00'), { from: at('17:00'), to: at('19:30') })
    assert.deepEqual(defaultWindow(at('21:00'), '00:30'), { from: at('21:00'), to: at('22:30') })
    assert.equal(defaultWindow(at('22:50'), '23:30'), null)
  })

  it('coloca con descansos y esquiva el baloncesto', () => {
    const { placed, out } = layout([{ id: 1, minutes: 45 }, { id: 2, minutes: 30 }, { id: 3, minutes: 20 }], at('17:00'), at('21:00'), [basket])
    assert.deepEqual(placed.map((p) => [p.id, toClock(p.start)]), [[1, '17:00'], [2, '20:15']])
    assert.deepEqual(out.map((o) => o.id), [3])
  })

  it('lo corto aprovecha un hueco anterior', () => {
    const { placed } = layout([{ id: 1, minutes: 40 }, { id: 2, minutes: 60 }, { id: 3, minutes: 10 }], at('17:00'), at('22:00'), [basket])
    assert.deepEqual(placed.map((p) => [p.id, toClock(p.start)]), [[1, '17:00'], [3, '17:50'], [2, '20:15']])
  })

  it('ocupaciones que se pisan o quedan fuera no rompen nada', () => {
    const busy = [{ from: at('17:30'), to: at('18:30') }, { from: at('18:00'), to: at('19:00') }, { from: at('10:00'), to: at('11:00') }, { from: at('22:00'), to: at('23:00') }]
    const { placed } = layout([{ id: 1, minutes: 30 }, { id: 2, minutes: 30 }], at('17:00'), at('20:00'), busy)
    assert.deepEqual(placed.map((p) => toClock(p.start)), ['17:00', '19:00'])
    assert.deepEqual(layout([{ minutes: 10 }], at('17:00'), at('20:00'), [{ from: at('16:00'), to: at('21:00') }]).placed, [])
  })

  it('lo que se repite sale su día; dos horas o más es un día cargado', () => {
    assert.equal(busyOn([basket], WED).length, 1)
    assert.equal(busyOn([basket, { ...basket, id: 'x', once: THU }], THU).length, 1)
    assert.deepEqual([isHeavyDay([basket], WED), isHeavyDay([basket], THU)], [true, false])
  })

  it('primero lo de mañana, luego el examen de hoy, y tus tareas después', () => {
    const exam: StudyItem = { id: 'e', kind: 'exam', subject: 'Historia', due: '2027-01-18', createdAt: 1, boxes: { minutes: 30, days: [WED, THU] } }
    const list = planCandidates(ctx({ tasks: [task('leer', { moment: 'night' }), task('Ordenar'), task('agua', { origin: 'mentax', templateId: 'health-water' })], study: study(exam, hw('lejos', '2027-01-22'), hw('ya', THU)) }))
    assert.deepEqual(list.map((c) => c.target.refId), ['ya', 'e', 'lejos', 'Ordenar', 'leer'])
    assert.equal(list[1].why, 'Rato 1 de 2 · examen el lunes')
  })

  it('no propone lo ya hecho', () => {
    const done = { id: `Ordenar|${WED}`, taskId: 'Ordenar', date: WED, at: 1 }
    assert.deepEqual(planCandidates(ctx({ tasks: [task('Ordenar')], completions: [done], study: study(hw('a', THU, { doneOn: WED })) })), [])
  })

  const plan: DayPlan = { date: WED, from: at('17:00'), to: at('20:00'), createdAt: 1, items: [{ id: 'p1', source: 'study', refId: 'a', minutes: 30, start: at('17:00') }, { id: 'p2', source: 'task', refId: 'Ordenar', minutes: 20, start: at('17:35') }, { id: 'p3', source: 'task', refId: 'borrada', minutes: 20, start: at('18:00') }] }

  it('sabe qué va hecho, a qué hora acabas y olvida lo borrado', () => {
    const rows = planRows(plan, ctx({ tasks: [task('Ordenar')], study: study(hw('a', THU, { doneOn: WED })) }))
    assert.deepEqual(rows.map((r) => [r.id, r.done]), [['p1', true], ['p2', false]])
    assert.equal(toClock(endOf(rows)!), '17:55')
    assert.deepEqual([rows[1].target.planId, rows[1].target.minutes], ['p2', 20])
  })

  it('si vas tarde lo dice y lo recoloca sin pasarse de tu hora', () => {
    const c = ctx({ tasks: [task('Ordenar')], study: study(hw('a', THU)) })
    const rows = planRows(plan, c)
    assert.equal(lateBy(rows, at('17:08')), 0)
    assert.equal(lateBy(rows, at('17:42')), 42)
    const next = replan(plan, rows, at('17:42'), [])
    assert.deepEqual(planRows(next.plan, c).map((r) => toClock(r.start)), ['17:45', '18:20'])
    const late = replan(plan, rows, at('19:22'), [])
    assert.deepEqual([late.out.map((r) => r.id), planRows(late.plan, c).map((r) => r.id)], [['p2'], ['p1']])
  })

  it('al recolocar, lo que aún llega a su hora no se mueve', () => {
    const c = ctx({ tasks: [task('Ordenar')], study: study(hw('a', THU)) })
    const night: DayPlan = { ...plan, to: at('21:30'), items: [plan.items[0], { ...plan.items[1], start: at('21:00') }] }
    assert.deepEqual(planRows(replan(night, planRows(night, c), at('17:42'), []).plan, c).map((r) => toClock(r.start)), ['17:45', '21:00'])
  })

  it('un bloque largo no alarga el reloj', () => {
    const long: DayPlan = { ...plan, items: [{ ...plan.items[1], minutes: 180 }] }
    const [row] = planRows(long, ctx({ tasks: [task('Ordenar')] }))
    assert.deepEqual([row.minutes, row.target.minutes], [180, 120])
  })

  it('pone, cambia y quita cosas del plan', () => {
    const first = withItems(null, [{ id: 'x', source: 'task', refId: 'Ordenar', minutes: 30, start: at('18:00') }], WED, at('20:30'), 7)
    assert.deepEqual([toClock(first.from), toClock(first.to), first.createdAt], ['18:00', '20:30', 7])
    const later = withItems(first, [{ ...first.items[0], start: at('21:00') }], WED, 0)
    assert.deepEqual([later.items.length, toClock(later.from), toClock(later.to)], [1, '21:00', '21:30'])
    assert.equal(withoutItem(later, 'x'), null)
    assert.equal(withoutItem(plan, 'p1')?.items.length, 2)
  })

  it('lo que ya tiene hora no sale como pendiente; un examen con dos ratos, una vez por rato', () => {
    const exam: StudyItem = { id: 'e', kind: 'exam', subject: 'Historia', due: '2027-01-18', createdAt: 1, boxes: { minutes: 30, days: [WED, WED] } }
    const c = ctx({ tasks: [task('Ordenar')], study: study(exam) })
    const all = planCandidates(c)
    const placed = withItems(null, [{ id: 'x', source: 'study', refId: 'e', minutes: 30, start: at('17:00') }], WED, at('20:00'))
    assert.deepEqual([all.length, unplaced(all, planRows(placed, c)).map((u) => u.target.refId)], [3, ['e', 'Ordenar']])
  })

  it('un hueco nuevo respeta lo que ya hay y su descanso', () => {
    const taken = takenBy([{ start: at('17:00'), minutes: 45 }], [basket])
    assert.deepEqual(layout([{ minutes: 5 }, { minutes: 30 }], at('17:00'), at('21:00'), taken).placed.map((p) => toClock(p.start)), ['17:55', '20:15'])
  })
})
