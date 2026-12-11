import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { cleanChat, cleanNight, cleanWeek, cleanWeekGoals, HELP_ONLY_MESSAGE } from './contract'
import { nightPrompt, weekGoalsPrompt, weekPrompt } from './prompts'

/** La ayuda que manda la IA no se pierde nunca por un formato incompleto (auditoría 2026-12, S-2 y S-3). */
describe('IA: la ayuda profesional nunca se descarta', () => {
  it('noche: ayuda sin frase o sin mensaje se conserva; sin frase motivadora y con tono más suave', () => {
    const sinFrase = cleanNight({ mensaje: 'Me preocupa lo que cuentas.', frase: '', animo: 1, ajuste: 1, ayudaProfesional: 'Llama al 024.' })
    assert.equal(sinFrase?.ayuda, 'Llama al 024.')
    assert.equal(sinFrase?.frase, '')
    assert.equal(sinFrase?.ajuste, -1)
    const sinMensaje = cleanNight({ mensaje: '', frase: 'x', ayudaProfesional: 'Llama al 024.' })
    assert.equal(sinMensaje?.mensaje, HELP_ONLY_MESSAGE)
    const conFrase = cleanNight({ mensaje: 'Duro.', frase: 'Ánimo, campeón', ayudaProfesional: 'Llama al 024.' })
    assert.equal(conFrase?.frase, '')
  })

  it('chat: ayuda sin mensaje se conserva', () => {
    assert.deepEqual(cleanChat({ mensaje: '', ayudaProfesional: 'Llama al 024.' }), { mensaje: HELP_ONLY_MESSAGE, ayuda: 'Llama al 024.' })
  })

  it('repaso semanal y objetivos: traen la ayuda', () => {
    assert.equal(cleanWeek({ comentario: 'Semana dura.', frase: 'x', ayudaProfesional: 'Llama al 024.' })?.ayuda, 'Llama al 024.')
    assert.equal(cleanWeek({ comentario: 'Bien.', frase: 'Sigue.', ayudaProfesional: '' })?.ayuda, null)
    assert.equal(cleanWeek({ comentario: '', frase: '', ayudaProfesional: '' }), null)
    assert.equal(cleanWeekGoals({ comentario: '', objetivos: [], ayudaProfesional: 'Llama al 024.' })?.ayuda, 'Llama al 024.')
  })

  const persona = (edad: number) => ({ nombre: 'P', edad, directo: 4, areas: [], levanta: '7', acuesta: '23' })
  const stats = { rutina: null, racha: 0, dias: [], objetivosHechos: 0, objetivosTotal: 0 }
  it('los prompts del repaso piden ayuda y reglas de crisis; ANAR solo a menores', () => {
    const w = weekPrompt({ persona: persona(30), semana: 's', loQuePiensa: 'x', datos: stats, noches: [] })
    assert.match(w.system, /ayudaProfesional/)
    assert.match(w.system, /NO menciones su rutina, racha/)
    assert.ok((w.schema.required as string[]).includes('ayudaProfesional'))
    assert.doesNotMatch(w.system, /ANAR/)
    const g = weekGoalsPrompt({ persona: persona(15), semana: 's', datos: stats, texto: 'x' })
    assert.match(g.system, /ANAR/)
    const n = nightPrompt({ persona: persona(30), rutina: { hoy: [], semana: [], racha: 0, objetivos: [], semanaObjetivos: [] }, diaSemana: 'lunes', texto: 'x', minutos: 5, anteriores: [] })
    assert.doesNotMatch(n.system, /ANAR/)
  })
})
