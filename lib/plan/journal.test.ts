import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import type { Night } from '../model'
import { cleanPrompts } from '../ai/contract'
import { sanitizeNight } from '../store/sanitize'
import { dayChat, dayText, GENERAL_PROMPTS, localPrompts, usedPrompts } from './journal'

const night = (over: Partial<Night> = {}): Night => ({ date: '2026-12-20', text: 'Hoy me he agobiado con el examen.', minutes: 5, chat: [], createdAt: 1, updatedAt: 2, ...over })

describe('journaling: varias entradas al día', () => {
  it('sin entradas anteriores, el texto del día es el de siempre', () => {
    assert.equal(dayText(night()), 'Hoy me he agobiado con el examen.')
  })

  it('junta las entradas anteriores y la actual, con la pregunta guía delante', () => {
    const n = night({
      prompt: '¿Qué has aprendido de ti hoy?',
      text: 'Que me rindo pronto.',
      chat: [{ role: 'me', text: 'sí', at: 5 }],
      entries: [{ id: 'e1', prompt: null, text: 'Por la mañana bien.', minutes: 2, chat: [{ role: 'me', text: 'vale', at: 3 }], createdAt: 1 }],
    })
    assert.equal(dayText(n), 'Por la mañana bien.\n\n(¿Qué has aprendido de ti hoy?) Que me rindo pronto.')
    assert.deepEqual(dayChat(n).map((l) => l.text), ['vale', 'sí'])
  })

  it('las preguntas usadas salen de la más reciente a la más antigua', () => {
    const list = usedPrompts([night({ date: '2026-12-18', prompt: 'A?' }), night({ date: '2026-12-20', prompt: 'C?', entries: [{ id: 'x', prompt: 'B?', text: 't', minutes: 5, chat: [], createdAt: 1 }] })])
    assert.deepEqual(list, ['C?', 'B?', 'A?'])
  })

  it('el saneado conserva la pregunta y las entradas, y descarta las vacías', () => {
    const n = sanitizeNight({ ...night({ prompt: 'P?' }), entries: [{ id: 'a', prompt: '', text: 'algo', minutes: 9, chat: 'x' }, { text: '  ' }, 'basura'] })
    assert.equal(n?.prompt, 'P?')
    assert.equal(n?.entries?.length, 1)
    assert.deepEqual(n?.entries?.[0], { id: 'a', prompt: null, text: 'algo', minutes: 5, chat: [], createdAt: 0 })
  })

  it('una noche antigua (sin campos nuevos) sigue igual', () => {
    const n = sanitizeNight(night())
    assert.equal(n?.prompt, undefined)
    assert.equal(n?.entries, undefined)
  })
})

describe('preguntas guía de reserva', () => {
  it('da tres distintas, una de sus áreas, estables para el mismo día', () => {
    const a = localPrompts('2026-12-21', ['sleep'], [])
    assert.equal(a.length, 3)
    assert.equal(new Set(a).size, 3)
    assert.ok(a[0].includes('sueño') || a[0].includes('duermes'))
    assert.deepEqual(localPrompts('2026-12-21', ['sleep'], []), a)
  })

  it('no repite las usadas hace poco', () => {
    const used = GENERAL_PROMPTS.slice(0, 10)
    for (const p of localPrompts('2026-12-22', [], used)) assert.ok(!used.includes(p))
  })

  it('cambian de un día a otro', () => {
    assert.notDeepEqual(localPrompts('2026-12-21', [], []), localPrompts('2026-12-22', [], []))
  })
})

describe('limpieza de las preguntas de la IA', () => {
  it('se queda con preguntas de verdad, sin numerar y sin repetir', () => {
    const r = cleanPrompts({ preguntas: ['1. ¿Qué te ha pesado hoy?', '¿Qué te ha pesado hoy?', 'Escribe sobre tu día', 'Qué te hizo sonreír hoy?', '¿Qué te frena con el examen?'] })
    assert.deepEqual(r?.preguntas, ['¿Qué te ha pesado hoy?', '¿Qué te hizo sonreír hoy?', '¿Qué te frena con el examen?'])
  })

  it('con menos de dos sirve la reserva', () => {
    assert.equal(cleanPrompts({ preguntas: ['¿Hola qué tal?'] }), null)
    assert.equal(cleanPrompts({}), null)
  })
})
