import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { cleanCookie } from '../ai/contract'
import { addDays } from '../dates'
import { cookieTheme, LOCAL_PHRASES, localPhrase } from './phrases'

describe('la galleta de la suerte', () => {
  it('el tema cambia cada día', () => {
    for (let i = 0; i < 30; i++) {
      const d = addDays('2026-12-01', i)
      assert.notEqual(cookieTheme(d, 'Alex'), cookieTheme(addDays(d, 1), 'Alex'))
    }
  })

  it('las frases de reserva son cortas y no se repiten en mes y medio', () => {
    for (const p of LOCAL_PHRASES) assert.ok(p.split(/\s+/).length <= 12, p)
    const month = Array.from({ length: LOCAL_PHRASES.length }, (_, i) => localPhrase(addDays('2026-12-01', i), 'Alex'))
    assert.equal(new Set(month).size, LOCAL_PHRASES.length)
  })

  it('una frase de la IA demasiado larga no vale', () => {
    assert.deepEqual(cleanCookie({ frase: 'Hoy, empieza por lo fácil.' }), { frase: 'Hoy, empieza por lo fácil.' })
    assert.equal(cleanCookie({ frase: Array(25).fill('palabra').join(' ') }), null)
  })
})
