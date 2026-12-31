import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import type { Night } from '../model'
import { cleanPrompts } from '../ai/contract'
import { sanitizeNight } from '../store/sanitize'
import { DAY_PROMPT, dayChat, dayMood, dayPath, dayText, FEELINGS, feelingsFor, followUps, GENERAL_PROMPTS, localPrompts, lookBack, nextQuestion, OTHER_PATHS, pageText, pathOf, replyLength, searchNights, stepsFor, usedPrompts, youPath } from './journal'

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

describe('cómo ha ido el día', () => {
  it('manda lo que dice la persona; si no dijo nada, lo que leyó la IA', () => {
    const reply = { mensaje: 'x', pregunta: null, frase: '', animo: 4 as const, ayuda: null, createdAt: 1 }
    assert.equal(dayMood(night({ mood: 2, reply })), 2)
    assert.equal(dayMood(night({ reply })), 4)
    assert.equal(dayMood(night()), null)
  })

  it('las palabras que ya eligió siguen a la vista aunque cambie el ánimo', () => {
    assert.ok(!feelingsFor(5).includes('culpa'))
    assert.ok(feelingsFor(5, ['culpa']).includes('culpa'))
    for (const m of [1, 2, 3, 4, 5] as const) for (const f of feelingsFor(m)) assert.ok((FEELINGS as readonly string[]).includes(f), f)
  })

  it('el saneado guarda el ánimo, las palabras de la lista, las preguntas y lo privado; lo raro, fuera', () => {
    const n = sanitizeNight({ ...night(), mood: 2, feelings: ['enfado', 'inventada', 'calma', 'culpa', 'miedo'], guide: ['¿A?', 3, ''], private: true, entries: [{ id: 'a', text: 'algo', private: true, guide: ['¿B?'] }] })
    assert.equal(n?.mood, 2)
    assert.equal(n?.feelings?.length, 3)
    assert.ok(!n?.feelings?.includes('inventada'))
    assert.deepEqual([n?.guide, n?.private, n?.entries?.[0].private, n?.entries?.[0].guide], [['¿A?'], true, true, ['¿B?']])
    assert.equal(sanitizeNight({ ...night(), mood: 9, private: 'sí' })?.mood, undefined)
    assert.equal(sanitizeNight({ ...night(), private: 'sí' })?.private, undefined)
  })
})

describe('la página guía', () => {
  it('empieza siempre igual y sigue según cómo está', () => {
    const steps = (mood: 1 | 3 | 5 | null, feelings: string[] = []) => dayPath('2026-12-31', mood, feelings).steps
    for (const s of [steps(null), steps(1), steps(5)]) assert.deepEqual([s[0], s.length], [DAY_PROMPT, 3])
    assert.notDeepEqual(steps(1), steps(5))
    assert.notDeepEqual(steps(1, ['enfado']), steps(1, ['agobio']))
    assert.deepEqual(steps(5, ['cansancio']), steps(5), 'un buen día cansado sigue siendo un buen día')
  })

  it('en un día malo no pregunta «por qué» en ningún paso (invita a darle vueltas)', () => {
    for (const mood of [1, 2] as const)
      for (const f of [[], ...FEELINGS.map((x) => [x])])
        for (let d = 1; d <= 6; d++) for (const q of followUps(`2026-12-0${d}`, mood, f)) assert.doesNotMatch(q, /por qué/i)
  })

  it('cambia de un día a otro', () => {
    assert.notDeepEqual(followUps('2026-12-30', 3), followUps('2026-12-31', 3))
  })

  it('las preguntas salen de una en una y se acaban; en blanco no hay', () => {
    const { steps } = OTHER_PATHS[0]
    assert.equal(nextQuestion(steps, steps.slice(0, 1)), steps[1])
    assert.equal(nextQuestion(steps, steps), null)
    assert.equal(nextQuestion([], []), null)
  })

  it('con 2 minutos se queda en la primera y la última', () => {
    const path = dayPath('2026-12-31', 2)
    assert.deepEqual(stepsFor(path, true), [path.steps[0], path.steps[2]])
    assert.equal(stepsFor(youPath('¿Y eso?'), true).length, 2)
  })

  it('al volver a una entrada, sigue por el tema con el que empezó', () => {
    assert.equal(pathOf(null), 'free')
    assert.equal(pathOf(DAY_PROMPT), null)
    assert.equal(pathOf(OTHER_PATHS[1].steps[0]), OTHER_PATHS[1])
    const own = pathOf('¿Qué te frena con el examen?')
    assert.ok(own && own !== 'free' && own.id === 'you')
  })

  it('ninguna pregunta marca el género ni se contesta con sí o no por descuido', () => {
    const all = [...OTHER_PATHS.flatMap((p) => p.steps), ...GENERAL_PROMPTS, ...[1, 3, 5].flatMap((m) => FEELINGS.flatMap((f) => followUps('2026-12-31', m as 1 | 3 | 5, [f])))]
    for (const q of all) assert.doesNotMatch(q, /\b(cansad|agobiad|content|orgullos|tranquil|sol)[oa]\b/i, q)
  })

  it('la extensión de la respuesta sale de lo que ha escrito', () => {
    assert.deepEqual([replyLength('hoy bien'), replyLength('a '.repeat(80)), replyLength('a '.repeat(300))], [2, 5, 0])
  })
})

describe('solo para mí', () => {
  it('lo privado se ve en la página, pero no en lo que lee la IA', () => {
    const n = night({ text: 'Secreto.', private: true, chat: [{ role: 'me', text: 'secreto', at: 1 }], entries: [{ id: 'e', prompt: null, text: 'Lo de la mañana.', minutes: 0, chat: [], createdAt: 1 }] })
    assert.equal(dayText(n), 'Lo de la mañana.')
    assert.deepEqual(dayChat(n), [])
    assert.equal(pageText(n), 'Lo de la mañana.\n\nSecreto.')
  })
})

describe('volver a leer', () => {
  const long = 'Hoy he quedado con Marta y hemos ido andando hasta la playa, que hacía mucho que no iba.'
  it('busca sin tildes ni mayúsculas, con todas las palabras', () => {
    const list = [night({ date: '2026-12-01', text: 'El examen de Matemáticas' }), night({ date: '2026-12-02', text: 'La playa', feelings: ['alegría'] })]
    assert.deepEqual(searchNights(list, 'matematicas EXAMEN').map((n) => n.date), ['2026-12-01'])
    assert.deepEqual(searchNights(list, 'alegria').map((n) => n.date), ['2026-12-02'])
    assert.equal(searchNights(list, 'playa examen').length, 0)
    assert.equal(searchNights(list, '  ').length, 2)
  })

  it('trae una página de hace un mes, nunca un día malo ni uno con señales de riesgo', () => {
    const back = (over: Partial<Night>) => lookBack([night({ date: '2026-12-01', text: long, ...over })], '2026-12-31')
    assert.equal(back({})?.label, 'Hace un mes')
    assert.equal(back({ mood: 2 }), null)
    assert.equal(back({ text: 'Bien.' }), null)
    assert.equal(back({ text: `${long} Pero no quiero vivir así, me quiero morir.` }), null)
    assert.equal(lookBack([night({ date: '2026-12-05', text: long })], '2026-12-31'), null)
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

  it('las que abren siempre la página no cuentan como usadas', () => {
    assert.deepEqual(usedPrompts([night({ prompt: DAY_PROMPT }), night({ prompt: OTHER_PATHS[0].steps[0] }), night({ prompt: '¿Y eso?' })]), ['¿Y eso?'])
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
