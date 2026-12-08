import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { AREA_IDS } from '../model'
import { AREA_QUESTIONS, areaLines, easyAreas, keepAreas, preferredTemplates, screenGoalHours } from './area-questions'
import { screenTaskTitle } from './screen'
import { firstTaskFor, proposeDay, TEMPLATES } from './proposals'

describe('las preguntas de cada área', () => {
  it('cada área tiene sus preguntas y sus tareas existen en el banco', () => {
    for (const area of AREA_IDS) {
      assert.ok(AREA_QUESTIONS[area].questions.length >= 2, area)
      for (const q of AREA_QUESTIONS[area].questions)
        for (const o of q.options)
          for (const id of o.templates ?? []) assert.ok(TEMPLATES.some((t) => t.id === id && t.area === area), `${area}/${o.id}: ${id}`)
    }
  })

  it('lo que contestas elige la primera tarea y las propuestas', () => {
    const answers = { habits: { which: ['smoke', 'games'], when: ['bored'] } }
    assert.deepEqual(preferredTemplates('habits', answers), ['habits-smoke', 'habits-games'])
    assert.equal(firstTaskFor('habits', preferredTemplates('habits', answers))?.id, 'habits-smoke')
    const drafts = proposeDay({ date: '2026-12-08', areas: ['habits'], objectives: [], history: [], exclude: ['habits-smoke'], prefer: { habits: ['habits-smoke', 'habits-games'] } })
    assert.equal(drafts[0].templateId, 'habits-games')
  })

  it('si dices que estás empezando, la primera propuesta es la fácil', () => {
    const answers = { sport: { now: ['none'] } }
    assert.deepEqual(easyAreas(answers), ['sport'])
    const [draft] = proposeDay({ date: '2026-12-08', areas: ['sport'], objectives: [], history: [], startEasy: easyAreas(answers) })
    assert.equal(draft.level, 'easy')
    assert.notEqual(draft.templateId, 'sport-practice')
  })

  it('las tareas que dan algo por hecho solo salen si lo elegiste', () => {
    for (let d = 1; d <= 20; d++) {
      const date = `2026-12-${String(d).padStart(2, '0')}`
      for (const p of proposeDay({ date, areas: ['habits', 'sport', 'people'], objectives: [], history: [] })) assert.ok(!TEMPLATES.find((x) => x.id === p.templateId)?.chosenOnly, p.templateId)
    }
  })

  it('llega a la IA en frases y se quita al quitar el área', () => {
    const answers = { sleep: { now: ['tired'], focus: ['late', 'phone'] }, money: { now: ['ok'] } }
    const lines = areaLines(answers)
    assert.ok(lines[0].startsWith('Sueño — '))
    assert.ok(lines[0].includes('me acuesto tarde, el móvil en la cama'))
    assert.deepEqual(Object.keys(keepAreas(answers, ['sleep'])), ['sleep'])
  })

  it('el tiempo de móvil que quieres se convierte en tarea diaria', () => {
    const answers = { habits: { screen: ['6'], screenGoal: ['2'] } }
    assert.equal(screenGoalHours(['habits'], answers), 2)
    assert.equal(screenTaskTitle(2), 'Menos de 2 h de móvil hoy')
    assert.equal(screenGoalHours(['sleep'], answers), null)
    assert.equal(screenGoalHours(['habits'], {}), null)
  })
})
