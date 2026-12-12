import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { dismissIdea, ideasDue, ideasKey, IDEAS_AFTER_CHANGE, IDEAS_EVERY, mergeIdeas, visibleIdeas, type GoalIdeas } from './vision'
import type { Objective } from '../model'

const NOW = Date.UTC(2026, 11, 10, 12)
const obj = (title: string, status: Objective['status'] = 'active'): Objective => ({ id: title, title, horizon: 'short', kind: 'date', status, createdAt: NOW, updatedAt: NOW })
const VISION = 'Vivir tranquilo, en forma y con tiempo para mis amigos'
const idea = (id: string, title: string) => ({ id, title, horizon: 'medium' as const, why: 'Te acerca a la vida que quieres.' })

describe('la vida que quieres', () => {
  it('sin visión no pide ideas; con visión, la primera vez sí', () => {
    assert.equal(ideasDue(null, '', [], NOW), false)
    assert.equal(ideasDue(null, VISION, [], NOW), true)
  })

  it('si cambian la visión o los objetivos, vuelve a pedir pasado un rato; si no, una vez por semana', () => {
    const state: GoalIdeas = { key: ideasKey(VISION, [obj('Correr')]), items: [], dismissed: [], updatedAt: NOW }
    assert.equal(ideasDue(state, VISION, [obj('Correr')], NOW + IDEAS_AFTER_CHANGE), false)
    assert.equal(ideasDue(state, VISION, [obj('Correr'), obj('Leer')], NOW + 60_000), false)
    assert.equal(ideasDue(state, VISION, [obj('Correr'), obj('Leer')], NOW + IDEAS_AFTER_CHANGE), true)
    assert.equal(ideasDue(state, VISION, [obj('Correr')], NOW + IDEAS_EVERY), true)
    // Conseguir un objetivo también cuenta como cambio (deja de estar activo).
    assert.notEqual(ideasKey(VISION, [obj('Correr', 'done')]), state.key)
  })

  it('no enseña descartadas ni las que ya son objetivos (sin mirar mayúsculas ni tildes)', () => {
    const state: GoalIdeas = { key: 'k', items: [idea('a', 'Ahorrar 1.000 €'), idea('b', 'Aprender inglés'), idea('c', 'Ir al gimnasio')], dismissed: ['ir al gimnasio'], updatedAt: NOW }
    assert.deepEqual(visibleIdeas(state, [obj('Aprender ingles')]).map((i) => i.id), ['a'])
  })

  it('al descartar, se recuerda para no volver a proponerla', () => {
    const state: GoalIdeas = { key: 'k', items: [idea('a', 'Ahorrar'), idea('b', 'Leer más')], dismissed: [], updatedAt: NOW }
    const after = dismissIdea(state, 'a')
    assert.deepEqual(after.items.map((i) => i.id), ['b'])
    assert.deepEqual(after.dismissed, ['Ahorrar'])
    const merged = mergeIdeas(after, [idea('x', 'Ahorrar'), idea('y', 'Dormir 8 horas'), idea('z', 'Cocinar en casa'), idea('w', 'Viajar sola')], 'k2', [], NOW)
    assert.deepEqual(merged.items.map((i) => i.id), ['y', 'z', 'w'])
    assert.deepEqual(merged.dismissed, ['Ahorrar'])
  })
})

describe('las ideas que devuelve la IA', () => {
  it('se quedan solo las bien formadas, como mucho 3', async () => {
    const { cleanGoalIdeas } = await import('../ai/contract')
    const out = cleanGoalIdeas({
      ideas: [
        { titulo: '«Ahorrar 1.000 € para el viaje».', plazo: 'medium', porque: 'Para vivir por tu cuenta.' },
        { titulo: 'Correr', plazo: 'eventually', porque: 'x' },
        { titulo: 'Ok', plazo: 'short', porque: 'Demasiado corto' },
        { titulo: 'Aprobar el B2 de inglés', plazo: 'long', porque: '' },
        { titulo: 'Leer 10 libros', plazo: 'short', porque: 'Te gusta aprender.' },
        { titulo: 'Cocinar en casa', plazo: 'short', porque: 'Salud.' },
        { titulo: 'Dormir 8 horas', plazo: 'short', porque: 'Energía.' },
      ],
    })
    assert.deepEqual(out?.ideas.map((i) => i.titulo), ['Ahorrar 1.000 € para el viaje', 'Leer 10 libros', 'Cocinar en casa'])
    assert.deepEqual(cleanGoalIdeas({ ideas: [] }), { ideas: [] })
    assert.equal(cleanGoalIdeas({}), null)
  })
})

describe('lo que Mentax ve en tu visión', () => {
  it('vale mientras no cambies lo que escribiste (sin contar mayúsculas ni espacios)', async () => {
    const { readFits, normalize } = await import('./vision')
    const read = { text: 'x', values: [], note: '', for: normalize(VISION), createdAt: NOW }
    assert.equal(readFits(read, `  ${VISION.toUpperCase()} `), true)
    assert.equal(readFits(read, 'Otra vida distinta'), false)
    assert.equal(readFits(null, VISION), false)
    assert.equal(readFits(read, ''), false)
  })
})
