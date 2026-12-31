import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { dayFacts } from './day-facts'
import { planProblem, type PlanCheck } from './plan-check'

const WED = '2027-01-13'
const base = dayFacts({ date: WED, now: 10 * 60, me: { occupation: 'school' }, tasks: [] })
const check = (extra: Partial<PlanCheck> = {}): PlanCheck => ({ facts: base, date: WED, student: true, taken: [], recent: [], rejected: [], maxMinutes: 30, ...extra })

describe('lo que propone la IA se comprueba', () => {
  it('una tarea concreta pasa', () => {
    for (const t of ['Hacer 15 tiros libres', 'Llamar a la abuela 10 minutos', 'Estirar 5 minutos antes de dormir', 'Ordenar los apuntes de Física']) assert.equal(planProblem(t, check()), null, t)
  })

  it('vagas, largas, de demasiado tiempo o de comida, no', () => {
    assert.equal(planProblem('Avanzar con el carnet', check()), 'vaga')
    assert.equal(planProblem('Cuidar a tu gente', check()), 'vaga')
    assert.equal(planProblem('Estudiar 45 minutos', check()), 'demasiado tiempo')
    assert.equal(planProblem('Contar las calorías de la cena', check()), 'comida')
    assert.equal(planProblem('Hacer una lista de todo lo que tienes pendiente y ponerlo en orden de importancia', check()), 'larga')
  })

  it('nada de ejercicio si ya entrena, salvo que sea su objetivo', () => {
    const c = check({ facts: { ...base, training: { title: 'Baloncesto', linked: false } } })
    assert.equal(planProblem('Correr 15 minutos', c), 'ya entrena')
    assert.equal(planProblem('Correr 15 minutos', c, true), null)
  })

  it('ni cosas de clase sin clase, ni de la mañana por la tarde', () => {
    assert.equal(planProblem('Repasar lo de clase', check({ facts: { ...base, school: false } })), 'no hay clase')
    assert.equal(planProblem('Beber agua al levantarte', check({ facts: { ...base, past: ['morning'] } })), 'ya ha pasado')
  })

  it('ni repetidas, ni rechazadas, ni de ayer', () => {
    assert.equal(planProblem('Ordenar la habitación', check({ taken: ['Recoger el cuarto'] })), 'repetida')
    assert.equal(planProblem('Ordenar la habitación', check({ rejected: [{ id: 'r', title: 'Recoger el cuarto', kind: 'never', date: '2026-01-01' }] })), 'rechazada')
    assert.equal(planProblem('Ordenar la habitación', check({ rejected: [{ id: 'r', title: 'Recoger el cuarto', kind: 'today', date: '2026-12-01' }] })), null, 'un «hoy no» de hace un mes ya no cuenta')
    assert.equal(planProblem('Ordenar la habitación', check({ recent: [{ tarea: 'Recoger el cuarto', fecha: '2027-01-12' }] })), 'reciente')
  })
})
