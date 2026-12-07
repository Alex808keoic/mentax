import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { areaProposalsFor, firstTasksFor, hasAbout, profileLines } from './profile'

describe('las respuestas iniciales', () => {
  it('llegan a la IA como frases, solo lo respondido', () => {
    const lines = profileLines({ occupation: 'school', dailyMinutes: '10', mood: 2, struggles: ['phone', 'stress'], barriers: ['one-fail'], strengths: ['friend'], support: 'clear', about: ' Tengo selectividad ' })
    assert.ok(lines.some((l) => l.includes('instituto')))
    assert.ok(lines.some((l) => l.includes('el móvil y las redes, el estrés o el agobio')))
    assert.ok(lines.some((l) => l.includes('si fallo un día, lo dejo todo')))
    assert.ok(lines.some((l) => l.includes('«Tengo selectividad»')))
    assert.deepEqual(profileLines({}), [])
  })

  it('el tiempo que dice tener limita las tareas', () => {
    assert.equal(firstTasksFor({ dailyMinutes: '10' }), 1)
    assert.equal(firstTasksFor({ dailyMinutes: '45' }), 3)
    assert.equal(firstTasksFor({}), 4)
    assert.equal(areaProposalsFor({ dailyMinutes: '25' }), 2)
    assert.equal(areaProposalsFor({}), 3)
  })

  it('sabe si quien empezó antes ya contestó «Sobre ti»', () => {
    assert.equal(hasAbout({}), false)
    assert.equal(hasAbout({ struggles: [] }), false)
    assert.equal(hasAbout({ energy: 'morning' }), true)
  })
})
