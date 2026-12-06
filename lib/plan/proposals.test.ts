import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { MAX_AREA_PROPOSALS, proposeDay, TEMPLATES, type ProposalHistory } from './proposals'
import { AREA_IDS } from '../model'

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
