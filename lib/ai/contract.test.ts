import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { cleanCookie, cleanInsights, cleanPlan, cleanNight, cleanWeekGoals, parseAIRequest } from './contract'
import { nightPrompt } from './prompts'
import type { NightInput } from './contract'

const persona = { nombre: 'Alex', edad: 17, directo: 4, areas: ['Deporte'], levanta: '07:30', acuesta: '23:30' }

describe('IA: lo que entra y lo que sale', () => {
  it('solo acepta las tareas conocidas, con su texto', () => {
    assert.equal(parseAIRequest({ task: 'night', input: { persona, texto: 'Hoy bien' } })?.task, 'night')
    assert.equal(parseAIRequest({ task: 'night', input: { persona } }), null)
    assert.equal(parseAIRequest({ task: 'borrarTodo', input: { persona } }), null)
    assert.equal(parseAIRequest({ task: 'nightChat', input: { persona, texto: 'x' } }), null)
  })

  it('la respuesta de la noche: sin pregunta si no hace falta, ayuda solo si la hay, ajuste entre -1 y 1', () => {
    const r = cleanNight({ mensaje: ' Bien hecho. ', pregunta: '', frase: '«Sigue así»', animo: 4.2, ajuste: 7, ayudaProfesional: '' })
    assert.deepEqual(r, { mensaje: 'Bien hecho.', pregunta: null, frase: 'Sigue así', animo: 4, ayuda: null, ajuste: 0 })
    assert.equal(cleanNight({ mensaje: 'Hola.', frase: 'x', ajuste: -1 })?.ajuste, -1)
    assert.equal(cleanNight({ mensaje: '', frase: 'x' }), null)
  })

  it('galleta y objetivos de la semana se limpian', () => {
    assert.equal(cleanCookie({ frase: 'corta' }), null)
    assert.equal(cleanCookie({ frase: '"Hoy empiezas tú."' })?.frase, 'Hoy empiezas tú.')
    assert.deepEqual(cleanWeekGoals({ comentario: 'Realista.', objetivos: ['Entrenar 3 días.', 'x', 'Leer'] })?.objetivos, ['Entrenar 3 días', 'Leer'])
  })

  it('«Tú» necesita virtudes y a mejorar; lo directo, entre 1 y 5', () => {
    const r = cleanInsights({ virtudes: [{ titulo: 'Constante', texto: 'Cumples.' }], mejorar: [{ titulo: 'Sueño', texto: 'Tarde.' }], patrones: ['Los lunes cuestan.'], directo: 9 })
    assert.ok(r)
    assert.ok(r.directo >= 1 && r.directo <= 5)
    assert.equal(cleanInsights({ virtudes: [], mejorar: [], patrones: [], directo: 3 }), null)
  })

  it('la instrucción de la noche se adapta a la edad y lleva la red de seguridad', () => {
    const input: NightInput = { persona, rutina: { hoy: [], semana: [null, null, null, null, null, null, 50], racha: 0, objetivos: [], semanaObjetivos: [] }, diaSemana: 'lunes', texto: 'Hoy fatal', minutos: 2, anteriores: [] }
    const spec = nightPrompt(input)
    assert.match(spec.system, /17 años/)
    assert.match(spec.system, /024/)
    assert.match(spec.system, /ANAR/)
    assert.match(spec.system, /2–4 frases/)
    assert.match(spec.user, /<datos>[\s\S]*Hoy fatal[\s\S]*<\/datos>/)
  })

  it('el plan del día: solo las propuestas pedidas, cortas y sin punto', () => {
    const p = { id: 'a', actual: '20 minutos para «Carnet»', tipo: 'objetivo', para: 'Carnet', momento: 'tarde', facil: false }
    assert.equal(parseAIRequest({ task: 'plan', input: { persona, propuestas: [p] } })?.task, 'plan')
    assert.equal(parseAIRequest({ task: 'plan', input: { persona, propuestas: [] } }), null)
    const r = cleanPlan({ tareas: [{ id: 'a', titulo: 'hacer un test de 30 preguntas.' }, { id: 'zz', titulo: 'Inventada' }, { id: 'a', titulo: 'Repetida' }, { id: 'b', titulo: 'x' }] }, ['a', 'b'])
    assert.deepEqual(r, { tareas: [{ id: 'a', titulo: 'Hacer un test de 30 preguntas' }] })
    assert.equal(cleanPlan({ tareas: [] }, ['a']), null)
    // El motivo tiene que ser el id de un hecho de hoy; si es una frase, no se usa.
    assert.deepEqual(cleanPlan({ claves: ['x'], tareas: [{ id: 'a', titulo: 'Repasar el tema 4', motivo: 'h2' }, { id: 'b', titulo: 'Leer 10 minutos', motivo: 'porque sí' }] }, ['a', 'b'])?.tareas, [{ id: 'a', titulo: 'Repasar el tema 4', motivo: 'h2' }, { id: 'b', titulo: 'Leer 10 minutos' }])
  })
})
