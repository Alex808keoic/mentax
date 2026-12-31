import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { addRejection, daysBetween, forgive, isResting, restDays, sameIdea, type Rejection } from './feedback'

const no = (date: string, kind: Rejection['kind'] = 'today', extra: Partial<Rejection> = {}): Rejection => ({ id: date + kind, title: 'Apartar algo para ahorrar', kind, date, templateId: 'money-save', ...extra })

describe('lo que dices que no quieres', () => {
  it('«hoy no» descansa cada vez más: 5, 21 y 90 días', () => {
    assert.deepEqual([0, 1, 2, 3].map(restDays), [0, 5, 21, 90])
    assert.equal(isResting('money-save', [no('2027-01-10')], '2027-01-14'), true)
    assert.equal(isResting('money-save', [no('2027-01-10')], '2027-01-15'), false)
    assert.equal(isResting('money-save', [no('2027-01-04'), no('2027-01-10')], '2027-01-30'), true)
    assert.equal(isResting('home-bed', [no('2027-01-10')], '2027-01-11'), false)
  })

  it('«no más» no vuelve nunca, hasta que la recuperas', () => {
    const list = addRejection([], no('2026-01-01', 'never'))
    assert.equal(isResting('money-save', list, '2027-12-31'), true)
    assert.equal(isResting('money-save', forgive(list, list[0].id), '2027-12-31'), false)
  })

  it('no apunta dos veces el mismo «no más» y no crece sin fin', () => {
    let list = addRejection([], no('2027-01-01', 'never'))
    list = addRejection(list, no('2027-01-02', 'never'))
    assert.equal(list.length, 1)
    for (let i = 1; i <= 60; i++) list = addRejection(list, no('2027-01-03', 'today', { id: `t${i}` }))
    assert.equal(list.filter((r) => r.kind === 'today').length, 40)
    assert.equal(list.filter((r) => r.kind === 'never').length, 1)
  })

  it('cuenta los días aunque cambie la hora', () => {
    assert.equal(daysBetween('2027-03-27', '2027-03-29'), 2)
    assert.equal(daysBetween('2026-10-24', '2026-10-26'), 2)
  })
})

describe('la misma idea con otras palabras', () => {
  const same: [string, string][] = [
    ['Recoger el cuarto 10 minutos', 'Ordenar la habitación'],
    ['Caminar 20 minutos', 'Dar un paseo de 15 minutos'],
    ['Hacer la cama', 'Hacer la cama al levantarte'],
    ['Leer 10 minutos', 'Leer un rato'],
  ]
  const different: [string, string][] = [
    ['Recoger el cuarto 10 minutos', 'Recoger la mesa después de cenar'],
    ['Llamar a la abuela', 'Llamar al dentista'],
    ['Leer 10 minutos', 'Leer las notas de Historia'],
    ['Estirar 5 minutos', 'Beber un vaso de agua'],
  ]
  for (const [a, b] of same) it(`«${a}» = «${b}»`, () => assert.ok(sameIdea(a, b) && sameIdea(b, a)))
  for (const [a, b] of different) it(`«${a}» ≠ «${b}»`, () => assert.ok(!sameIdea(a, b) && !sameIdea(b, a)))
})
