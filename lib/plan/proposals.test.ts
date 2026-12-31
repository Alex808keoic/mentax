import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { MAX_AREA_PROPOSALS, proposeDay, TEMPLATES, type ProposalHistory } from './proposals'
import { AREA_IDS } from '../model'
import { dayFacts, type DayFacts } from './day-facts'
import type { Rejection } from './feedback'

const day = (n: number) => `2026-12-${String(n).padStart(2, '0')}`

describe('las tareas que propone Mentax', () => {
  it('todas las áreas tienen tareas en el banco', () => {
    for (const area of AREA_IDS) assert.ok(TEMPLATES.filter((t) => t.area === area).length >= 3, area)
  })

  it('propone como mucho 3 de áreas y 2 de objetivos', () => {
    const drafts = proposeDay({ date: day(6), areas: [...AREA_IDS], objectives: [1, 2, 3].map((i) => ({ id: `o${i}`, title: `Objetivo ${i}`, status: 'active' as const })), history: [] })
    assert.equal(drafts.filter((d) => d.origin === 'mentax').length, MAX_AREA_PROPOSALS)
    assert.equal(drafts.filter((d) => d.origin === 'goal').length, 2)
  })

  it('es determinista: el mismo día da el mismo plan', () => {
    const input = { date: day(6), areas: ['health', 'sleep'] as const, objectives: [], history: [] }
    assert.deepEqual(proposeDay({ ...input, areas: [...input.areas] }), proposeDay({ ...input, areas: [...input.areas] }))
  })

  it('no repite la misma tarea dos días seguidos y va rotando', () => {
    let history: ProposalHistory[] = []
    const seen: string[] = []
    for (let d = 1; d <= 6; d++) {
      const [draft] = proposeDay({ date: day(d), areas: ['home'], objectives: [], history })
      if (seen.length) assert.notEqual(draft.templateId, seen[seen.length - 1])
      seen.push(draft.templateId)
      history = [...history, { date: day(d), templateId: draft.templateId, area: 'home', done: true }]
    }
    assert.ok(new Set(seen).size >= 3)
  })

  it('reparte entre áreas: primero las que hace más que no salen', () => {
    const history: ProposalHistory[] = [
      { date: day(5), area: 'health', templateId: 'health-water', done: true },
      { date: day(5), area: 'sport', templateId: 'sport-stretch', done: true },
      { date: day(5), area: 'sleep', templateId: 'sleep-time', done: true },
    ]
    const drafts = proposeDay({ date: day(6), areas: ['health', 'sport', 'sleep', 'home'], objectives: [], history })
    assert.ok(drafts.some((d) => d.area === 'home'))
  })

  it('si un área lleva dos días sin hacerse, propone la versión fácil y lo dice', () => {
    const history: ProposalHistory[] = [
      { date: day(4), area: 'sport', templateId: 'sport-walk', done: false },
      { date: day(5), area: 'sport', templateId: 'sport-pushups', done: false },
    ]
    const [draft] = proposeDay({ date: day(6), areas: ['sport'], objectives: [], history })
    assert.equal(draft.level, 'easy')
    assert.match(draft.note, /Versión fácil/)
    const template = TEMPLATES.find((t) => t.id === draft.templateId)!
    assert.equal(draft.title, template.easy)
  })

  it('no propone las que ya tienes como tareas fijas', () => {
    for (let d = 1; d <= 8; d++) {
      const [draft] = proposeDay({ date: day(d), areas: ['home'], objectives: [], history: [], exclude: ['home-bed'] })
      assert.notEqual(draft.templateId, 'home-bed')
    }
  })

  it('las de objetivos llevan su nombre y no salen los conseguidos', () => {
    const drafts = proposeDay({ date: day(6), areas: [], objectives: [{ id: 'a', title: 'Aprobar el carnet', status: 'active' }, { id: 'b', title: 'Correr 5 km', status: 'done' }], history: [] })
    assert.equal(drafts.length, 1)
    assert.match(drafts[0].title, /«Aprobar el carnet»/)
    assert.equal(drafts[0].objectiveId, 'a')
  })
})

describe('que lo que propone tenga sentido hoy', () => {
  const WED = '2027-01-13'
  const calm = dayFacts({ date: WED, now: 9 * 60, me: { occupation: 'school' }, tasks: [] })
  const run = (facts: Partial<DayFacts>, extra: Partial<Parameters<typeof proposeDay>[0]> = {}) => proposeDay({ date: WED, areas: [...AREA_IDS], objectives: [], history: [], ...extra, facts: { ...calm, ...facts } })
  const template = (id: string) => TEMPLATES.find((t) => t.id === id)!
  const no = (templateId: string, date: string, kind: Rejection['kind'] = 'today'): Rejection => ({ id: templateId + date, title: template(templateId).normal, templateId, area: template(templateId).area, date, kind })

  it('el día que entrena, nada de ejercicio en ninguna área', () => {
    for (const area of ['sport', 'health'] as const) for (const d of run({ training: { title: 'Baloncesto', linked: false } }, { areas: [area] })) assert.ok(!template(d.templateId).sport, d.title)
  })

  it('sin clase, nada de clase; y con un examen apuntado, nada de «estudiar» en general', () => {
    assert.deepEqual(run({ school: false, schoolTomorrow: false }, { areas: ['study'] }).filter((d) => template(d.templateId).study), [])
    assert.ok(run({ studying: true }, { areas: ['study'] }).every((d) => template(d.templateId).study !== 'general'))
  })

  it('por la tarde no propone cosas de la mañana', () => {
    for (const area of AREA_IDS) for (const d of run({ past: ['morning'] }, { areas: [area] })) assert.notEqual(d.moment, 'morning', d.title)
  })

  it('no propone lo que ya tienes con otras palabras', () => {
    for (let i = 0; i < 9; i++) assert.ok(run({ already: ['Hacer la cama', 'Recoger mi habitación'] }, { areas: ['home'], date: `2027-01-1${i}` }).every((d) => d.templateId !== 'home-bed'))
  })

  it('lo que quitas no vuelve al día siguiente, y lo de «no más» no vuelve', () => {
    for (const kind of ['today', 'never'] as const) assert.ok(run({}, { areas: ['money'], rejected: [no('money-save', '2027-01-12', kind)] }).every((d) => d.templateId !== 'money-save'))
  })

  it('un día cargado: como mucho una de área y una de objetivo, y cortas', () => {
    const drafts = run({ heavy: true }, { objectives: [1, 2].map((i) => ({ id: `o${i}`, title: `Objetivo ${i}`, status: 'active' as const })) })
    assert.deepEqual([drafts.filter((d) => d.origin === 'mentax').length, drafts.filter((d) => d.origin === 'goal').length], [1, 1])
    assert.ok(drafts.every((d) => d.level === 'easy'))
  })

  it('víspera de examen: dormir bien, y dice por qué', () => {
    const [d] = run({ exam: { subject: 'Historia', days: 1, when: 'mañana' }, heavy: true })
    assert.equal(d.area, 'sleep')
    assert.equal(d.note, 'Mañana tienes examen de Historia')
  })

  it('víspera: solo lo de esta noche; el mismo día del examen, no manda a dormir por él', () => {
    for (let i = 0; i < 9; i++) assert.equal(run({ exam: { subject: 'Historia', days: 1, when: 'mañana' }, heavy: true }, { date: `2027-01-1${i}` })[0].moment, 'night')
    assert.ok(run({ exam: { subject: 'Historia', days: 0, when: 'hoy' } }).every((d) => !/Historia/.test(d.note)))
  })

  it('ya levantado, no propone lo del momento de levantarse', () => {
    for (const area of AREA_IDS) for (const d of run({ awake: true }, { areas: [area] })) assert.ok(!template(d.templateId).waking, d.title)
  })

  it('con Finax conectada no pide apuntar los gastos', () => {
    for (let i = 0; i < 9; i++) assert.ok(run({ finax: true }, { areas: ['money'], date: `2027-01-1${i}` }).every((d) => d.templateId !== 'money-expenses'))
  })

  it('un objetivo que lleva tres sin hacer deja de salir a diario', () => {
    const objectives = [{ id: 'o', title: 'Aprender guitarra', status: 'active' as const, horizon: 'short' as const }]
    const past = (done: boolean): ProposalHistory[] => ['2027-01-10', '2027-01-11', '2027-01-12'].map((date) => ({ date, objectiveId: 'o', templateId: 'goal-20', done }))
    assert.equal(run({}, { areas: [], objectives, history: past(false) }).length, 0)
    assert.equal(run({}, { areas: [], objectives, history: past(true) }).length, 1)
  })

  it('una tarea que nunca hace deja de salir', () => {
    const history: ProposalHistory[] = ['2026-12-20', '2026-12-26', '2027-01-02', '2027-01-08'].map((date) => ({ date, templateId: 'home-bed', area: 'home', done: false }))
    assert.ok(run({}, { areas: ['home'], history }).every((d) => d.templateId !== 'home-bed'))
  })

  it('si no hay nada que pegue en un área, no rellena', () => {
    assert.deepEqual(run({}, { areas: ['home'], exclude: TEMPLATES.map((t) => t.id) }), [])
  })

  it('un objetivo a la vuelta de la esquina va antes que uno lejano, y lo dice', () => {
    const objectives = [
      { id: 'far', title: 'Vivir fuera', status: 'active' as const, horizon: 'long' as const },
      { id: 'near', title: 'Presentar el trabajo', status: 'active' as const, horizon: 'short' as const, due: '2027-01-16' },
    ]
    const goals = run({}, { areas: [], objectives })
    assert.equal(goals[0].objectiveId, 'near')
    assert.match(goals[0].note, /3 días/)
    const next = run({}, { areas: [], objectives, history: [{ date: '2027-01-12', objectiveId: 'far', templateId: 'goal-20', done: true }] })
    assert.ok(next.every((d) => d.objectiveId !== 'far'), 'uno de largo plazo no sale todos los días')
  })

  it('lo que prometió el domingo sale si la semana avanza', () => {
    assert.ok(run({}, { weekGoals: ['Llamar a los abuelos'] }).some((d) => d.title === 'Llamar a los abuelos' && d.note === 'Te comprometiste el domingo'))
    assert.ok(run({}, { date: '2027-01-11', weekGoals: ['Llamar a los abuelos'] }).every((d) => d.templateId !== 'week-goal'), 'el lunes aún no')
  })
})

describe('propone según lo que ha visto en sus días', () => {
  const D = '2027-01-13'
  const goal = { id: 'g', title: 'Aprobar el carnet', status: 'active' as const }

  it('lo que va con sus días buenos sale antes y dice por qué', () => {
    const areas = ['home', 'money', 'people', 'mind'] as const
    const first = (lifts: (typeof areas)[number][]) => proposeDay({ date: D, areas: [...areas], objectives: [], history: [], maxAreas: 1, lifts })[0]
    for (const a of areas) {
      assert.equal(first([a]).area, a)
      assert.match(first([a]).note, /días buenos/)
    }
  })

  it('lo de los objetivos, a la hora en que le salen las cosas', () => {
    const facts = dayFacts({ date: D, now: 8 * 60, me: { occupation: 'school' }, tasks: [] })
    const at = (goodMoment: 'morning' | 'night' | null, over: Partial<DayFacts> = {}) => proposeDay({ date: D, areas: [], objectives: [goal], history: [], goodMoment, facts: { ...facts, ...over } })[0].moment
    assert.equal(at('night'), 'night')
    assert.equal(at(null), 'afternoon')
    // Por la mañana solo si no hay clase.
    assert.equal(at('morning', { school: true }), 'afternoon')
    assert.equal(at('morning', { school: false }), 'morning')
  })

  it('un objetivo atascado: decidir cuándo, en vez de volver a pedir minutos', () => {
    const past = (done: boolean): ProposalHistory[] => ['goal-20', 'goal-15', 'goal-20'].map((templateId, i) => ({ date: `2027-01-0${i + 7}`, templateId, objectiveId: 'g', done }))
    // Otro día se hizo algo: esos días sí miraba Mentax.
    const [d] = proposeDay({ date: D, areas: [], objectives: [goal], history: past(false) })
    assert.match(d.title, /Decidir qué día y a qué hora harás «Aprobar el carnet»/)
    assert.match(d.note, /atascando/)
    assert.doesNotMatch(proposeDay({ date: D, areas: [], objectives: [goal], history: past(true) })[0].title, /Decidir/)
  })
})
