import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { cleanChat, cleanNight, helpText, type AIRequestBody } from './contract'
import { fitsGroq, GROQ_TOKENS, groqSpec, promptTokens, reasoningRoom, specOf, waitFor } from './tasks'

/** Fase 6 (2026-12-24): «Tú» y las reflexiones largas no cabían en el respaldo y se quedaban sin respuesta. */
const t = (n: number) => 'he estado pensando en lo de clase y en casa todo regular pero bien '.repeat(99).slice(0, n)
const persona = { nombre: 'P', edad: 16, directo: 4, areas: ['Sueño', 'Estudios'], levanta: '7', acuesta: '23', vida: t(600), sobre: Array(8).fill(t(90)), memoria: Array(12).fill(t(100)), estilo: t(100) }
const nights = (k: number, m: number) => Array.from({ length: k }, () => ({ fecha: '2026-12-01', texto: t(m), animo: 3, frase: t(80) }))
const rutina = { hoy: Array(6).fill({ tarea: t(40), hecha: false }), semana: [1, 2, 3, 4, 5, 6, 7], racha: 3, objetivos: Array(5).fill({ titulo: t(60), plazo: 'corto' }), semanaObjetivos: [] }
const NOW = `${t(2900)} esto es lo último que escribo hoy.`
const night = { task: 'night', input: { persona, rutina, diaSemana: 'lunes', texto: NOW, minutos: 0, anteriores: nights(4, 600), antesHoy: Array(3).fill({ texto: t(1200), respuesta: t(600) }) } } as unknown as AIRequestBody
const insights = { task: 'insights', input: { persona, noches: nights(20, 350), porDia: [1, 2, 3, 4, 5, 6, 7], tareas: Array(12).fill({ tarea: t(40), hechas: 3, de: 9 }), rachaMax: 5 } } as unknown as AIRequestBody
const short = { task: 'night', input: { persona: { ...persona, sobre: [], memoria: [] }, rutina, diaSemana: 'lunes', texto: 'bien', minutos: 2, anteriores: [] } } as unknown as AIRequestBody

describe('IA: la petición cabe en el respaldo', () => {
  it('las grandes no cabían y ahora sí, sin tocar lo que escribe hoy', () => {
    for (const body of [night, insights]) {
      const full = specOf(body)
      assert.ok(promptTokens(full) + full.maxOutputTokens + (full.reasoning === 'medium' ? 3_000 : 1_500) > GROQ_TOKENS)
      const s = groqSpec(body)
      assert.ok(fitsGroq(s) && promptTokens(s) + s.maxOutputTokens + reasoningRoom(s) <= GROQ_TOKENS, `${promptTokens(s)}`)
    }
    assert.ok(groqSpec(night).user.includes(NOW))
  })
  it('las normales van igual y no se modifica la petición original', () => {
    // Solo cambia la nota de voz del final.
    const { system, ...rest } = groqSpec(short), { system: base, ...same } = specOf(short)
    assert.deepEqual(rest, same)
    assert.ok(system.startsWith(base) && system.length - base.length < 700)
    const before = JSON.stringify(night)
    groqSpec(night)
    assert.equal(JSON.stringify(night), before)
    assert.equal(reasoningRoom(specOf(short)), 1_500)
  })
})

it('con otro proveedor detrás no se espera a uno colgado; el último tiene todo su tiempo', () => {
  assert.equal(waitFor('night', 30_000, true), 14_000)
  assert.equal(waitFor('week', 30_000, true), 20_000)
  assert.equal(waitFor('cookie', 15_000, false), 15_000)
  // Los dos juntos caben en lo que espera la app (55 s).
  assert.ok(waitFor('week', 30_000, true) + 30_000 < 55_000)
})

it('el texto de ayuda no repite lo que la IA diga de los teléfonos', () => {
  const wrong = 'Llama al 024 (línea de ayuda para menores).'
  assert.match(helpText(['life'], wrong), /024, es gratis/)
  assert.doesNotMatch(helpText([], wrong), /menores/)
  assert.equal(helpText([], 'Cuéntaselo hoy a alguien de confianza.'), 'Cuéntaselo hoy a alguien de confianza.')
  assert.match(helpText(['acute'], null), /112/)
})

it('una respuesta rota de la IA no llega a la pantalla', () => {
  const night = (mensaje: string) => cleanNight({ mensaje, pregunta: '¿Y eso?', frase: 'Mañana, otra vez.', animo: 3, ajuste: 0, ayudaProfesional: '' })
  assert.equal(night('Ese'), null)
  assert.ok(night('Me alegro mucho.'))
  assert.equal(cleanNight({ mensaje: 'Me dejas con la duda.', pregunta: '¿Qué ha pasado?', frase: '' })?.frase, '')
  assert.equal(cleanNight({ mensaje: 'Me dejas con la duda.', pregunta: '', frase: '' }), null)
  assert.equal(cleanChat({ mensaje: 'Es', ayudaProfesional: '' }), null)
  assert.ok(cleanChat({ mensaje: 'Claro.', ayudaProfesional: '' }))
})

it('con muy poco texto se le pide que pregunte en vez de suponer; con más, no', () => {
  const user = (texto: string) => specOf({ ...short, input: { ...short.input, texto } } as AIRequestBody).user
  assert.match(user('ha vuelto a pasar lo de siempre'), /Ha escrito muy poco/)
  assert.doesNotMatch(user('quiero morirme'), /Ha escrito muy poco/)
  assert.doesNotMatch(user('hoy he discutido con mi madre por el móvil y me he ido a mi cuarto'), /Ha escrito muy poco/)
})
