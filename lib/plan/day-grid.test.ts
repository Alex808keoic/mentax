import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import type { BusySlot } from '../model'
import { dayBlocks, dragged, LAST_MINUTE, moved, nextFree, peek, resized, tapped, withColumns } from './day-grid'
import { addSlot, changeSlot, dropSlot, toClock, toMinutes, type PlanRow } from './dayplan'

const at = toMinutes
const r = (from: string, to: string) => ({ from: at(from), to: at(to) })
const text = (x: { from: number; to: number }) => `${toClock(x.from)}–${toClock(x.to)}`
const WED = '2027-01-13'
const NEXT_WED = '2027-01-20'
const none = [false, false, false, false, false, false, false]
const wednesdays = none.map((_, i) => i === 2)
const basket: BusySlot = { id: 'b', title: 'Baloncesto', ...r('18:00', '20:00'), days: wednesdays }

describe('el calendario del día', () => {
  it('junta lo del plan y lo que pones tú, por hora', () => {
    const row: PlanRow = { id: 'p', source: 'task', refId: 't', minutes: 30, start: at('19:00'), target: { source: 'task', refId: 't', title: 'Leer' }, done: true }
    const study: BusySlot = { id: 's', title: 'Estudiar', ...r('16:00', '17:30'), days: none, once: WED, color: '#0090ff' }
    const blocks = dayBlocks([row], [basket, study], WED)
    assert.deepEqual(blocks.map((b) => [b.key, text(b), b.done, b.repeats]), [['slot:s', '16:00–17:30', false, false], ['slot:b', '18:00–20:00', false, true], ['plan:p', '19:00–19:30', true, false]])
    assert.equal(blocks[0].color, '#0090ff')
  })

  it('los que se pisan van al lado; los que no, a todo el ancho', () => {
    const cols = withColumns([r('16:00', '17:00'), r('18:00', '20:00'), r('18:30', '19:00'), r('19:00', '19:30'), r('20:00', '21:00')])
    assert.deepEqual(cols.map((c) => [c.col, c.cols]), [[0, 1], [0, 2], [1, 2], [1, 2], [0, 1]])
  })

  it('uno muy corto ocupa lo que se dibuja, para que no tape al siguiente', () => {
    assert.deepEqual(withColumns([r('16:00', '16:05'), r('16:10', '16:40')]).map((c) => c.cols), [2, 2])
  })

  it('mover y estirar caen en cuartos de hora y no se salen del día', () => {
    assert.equal(text(moved(r('17:00', '18:00'), 38)), '17:45–18:45')
    assert.equal(text(moved(r('17:05', '17:35'), 20)), '17:30–18:00')
    assert.equal(text(moved(r('00:30', '01:30'), -200)), '00:00–01:00')
    assert.deepEqual(moved(r('22:00', '23:00'), 500), { from: LAST_MINUTE - 60, to: LAST_MINUTE })
    assert.equal(text(resized(r('17:00', '18:00'), 25)), '17:00–18:30')
    assert.equal(text(resized(r('17:00', '18:00'), -300)), '17:00–17:15')
    assert.equal(resized(r('23:00', '23:30'), 300).to, LAST_MINUTE)
  })

  it('arrastrar en un hueco vale hacia abajo y hacia arriba', () => {
    assert.equal(text(dragged(at('17:03'), at('18:20'))), '17:00–18:15')
    assert.equal(text(dragged(at('18:20'), at('17:03'))), '17:00–18:15')
    assert.equal(text(dragged(at('17:03'), at('17:04'))), '17:00–17:15')
  })

  it('tocar crea una hora, o hasta lo siguiente', () => {
    assert.equal(text(tapped(at('17:40'), [])), '17:30–18:30')
    assert.equal(text(tapped(at('17:10'), [basket])), '17:00–18:00')
    assert.equal(text(tapped(at('17:40'), [basket])), '17:30–18:00')
    assert.equal(text(tapped(at('17:50'), [r('17:00', '17:35')])), '17:35–18:35')
    assert.equal(tapped(at('23:45'), []).to, LAST_MINUTE)
  })

  it('el botón de añadir busca el próximo hueco', () => {
    assert.equal(text(nextFree(at('17:10'), [])), '17:30–18:30')
    assert.equal(text(nextFree(at('17:40'), [basket])), '20:00–21:00')
    assert.equal(text(nextFree(null, [])), '17:00–18:00')
    assert.ok(nextFree(at('23:50'), []).to > nextFree(at('23:50'), []).from)
  })

  it('en Hoy se ven 6 horas como mucho, desde lo que viene', () => {
    const list = [r('08:00', '09:00'), r('17:00', '18:00'), r('19:30', '20:10'), r('23:00', '23:30')]
    assert.deepEqual(peek(list, at('10:00')), { from: at('17:00'), to: at('23:00'), later: 1 })
    assert.deepEqual(peek(list, at('20:00')), { from: at('19:00'), to: at('24:00'), later: 0 })
    assert.equal(peek(list, at('23:40')), null)
  })
})

describe('lo que se repite', () => {
  const on = (slots: readonly BusySlot[], date: string) => dayBlocks([], slots, date).map((b) => `${b.title} ${text(b)}`)

  it('moverlo un día no toca los demás', () => {
    const slots = changeSlot([basket], 'b', r('19:00', '21:00'), WED, 'day', 'copia')
    assert.deepEqual([on(slots, WED), on(slots, NEXT_WED)], [['Baloncesto 19:00–21:00'], ['Baloncesto 18:00–20:00']])
    assert.deepEqual(on(changeSlot(slots, 'copia', r('17:00', '18:00'), WED, 'day', 'otra'), WED), ['Baloncesto 17:00–18:00'])
  })

  it('cambiarlo siempre cambia todos, y quitarlo un día solo ese', () => {
    assert.deepEqual(on(changeSlot([basket], 'b', { title: 'Basket' }, WED, 'all', 'x'), NEXT_WED), ['Basket 18:00–20:00'])
    const skipped = dropSlot([basket], 'b', WED, 'day')
    assert.deepEqual([on(skipped, WED), on(skipped, NEXT_WED)], [[], ['Baloncesto 18:00–20:00']])
    assert.deepEqual(dropSlot([basket], 'b', WED, 'all'), [])
  })

  it('al añadir, limpia los días pasados', () => {
    const old: BusySlot = { id: 'v', title: 'Dentista', ...r('10:00', '11:00'), days: none, once: '2027-01-02' }
    const next = addSlot([old, { ...basket, skip: ['2027-01-06', NEXT_WED] }], { id: 'n', title: ' Cena ', ...r('21:00', '21:30'), days: none, once: WED }, WED)
    assert.deepEqual(next.map((s) => [s.title, s.skip]), [['Baloncesto', [NEXT_WED]], ['Cena', undefined]])
  })
})
