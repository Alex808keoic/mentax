import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { goalCheckDays, hasData, NO_DATA_TEXT, settleVerdict, verifyEvidence, type GoalCheckDay } from './goal-check'
import { cleanGoalCheck, parseAIRequest } from '../ai/contract'
import { goalCheckPrompt } from '../ai/prompts'
import type { Night, Task } from '../model'

const days: GoalCheckDay[] = [
  { dia: '2026-12-14', diaSemana: 'lunes', tareas: [{ tarea: 'Entrenar 30 minutos', hecha: true }, { tarea: 'Leer 10 páginas', hecha: false }], noche: 'Hoy he ido al gimnasio con Marcos y he acabado reventado.' },
  { dia: '2026-12-15', diaSemana: 'martes', tareas: [{ tarea: 'Entrenar 30 minutos', hecha: false }] },
]

describe('¿Lo has cumplido? Mentax no se inventa nada', () => {
  it('solo valen las citas literales de una noche (sin importar tildes ni mayúsculas)', () => {
    const ok = verifyEvidence([{ dia: '2026-12-14', fuente: 'noche', cita: '«he ido al gimnasio con Marcos»' }], days)
    assert.deepEqual(ok, [{ dia: '2026-12-14', fuente: 'noche', cita: 'he ido al gimnasio con Marcos' }])
    assert.equal(verifyEvidence([{ dia: '2026-12-14', fuente: 'noche', cita: 'he ido a correr con Marcos' }], days).length, 0)
    assert.equal(verifyEvidence([{ dia: '2026-12-15', fuente: 'noche', cita: 'he ido al gimnasio con Marcos' }], days).length, 0)
    assert.equal(verifyEvidence([{ dia: '2026-12-20', fuente: 'noche', cita: 'he ido al gimnasio' }], days).length, 0)
    assert.equal(verifyEvidence([{ dia: '2026-12-14', fuente: 'noche', cita: 'Hoy' }], days).length, 0)
  })

  it('las tareas existen ese día y si estaban hechas lo dicen los datos, no la IA', () => {
    const r = verifyEvidence([{ dia: '2026-12-15', fuente: 'rutina', cita: 'entrenar 30 minutos', hecha: true }, { dia: '2026-12-15', fuente: 'rutina', cita: 'Ir a natación' }], days)
    assert.deepEqual(r, [{ dia: '2026-12-15', fuente: 'rutina', cita: 'Entrenar 30 minutos', hecha: false }])
  })

  it('sin pruebas no hay veredicto: «no lo sé»', () => {
    assert.deepEqual(settleVerdict('cumplido', 'Seguro que sí.', []), { veredicto: 'sinDatos', explicacion: NO_DATA_TEXT, pruebas: [] })
    const unmarked = [{ dia: '2026-12-15', fuente: 'rutina' as const, cita: 'Entrenar 30 minutos', hecha: false }]
    assert.equal(settleVerdict('cumplido', 'Sí.', unmarked).veredicto, 'sinDatos')
    assert.equal(settleVerdict('noCumplido', 'No lo marcaste.', unmarked).veredicto, 'noCumplido')
    assert.equal(settleVerdict('inventado', 'x', unmarked).veredicto, 'sinDatos')
  })

  it('la limpieza del servidor comprueba las pruebas contra lo enviado', () => {
    const r = cleanGoalCheck({ veredicto: 'cumplido', explicacion: 'El lunes fuiste al gimnasio.', pruebas: [{ dia: '2026-12-14', fuente: 'noche', cita: 'fui a nadar 2 horas' }] }, { dias: days })
    assert.equal(r?.veredicto, 'sinDatos')
    const good = cleanGoalCheck({ veredicto: 'aMedias', explicacion: 'El lunes fuiste; el martes no lo marcaste.', pruebas: [{ dia: '2026-12-14', fuente: 'noche', cita: 'he ido al gimnasio' }, { dia: '2026-12-15', fuente: 'rutina', cita: 'Entrenar 30 minutos' }] }, { dias: days })
    assert.equal(good?.veredicto, 'aMedias')
    assert.equal(good?.pruebas.length, 2)
  })

  it('los días salen de la rutina y las noches; sin nada, no hay datos', () => {
    const task: Task = { id: 't1', title: 'Entrenar', desc: '', moment: 'afternoon', days: [true, true, true, true, true, true, true], origin: 'mine', createdAt: 0, updatedAt: 0 }
    const night: Night = { date: '2026-12-15', text: 'Hoy no he entrenado', minutes: 5, chat: [{ role: 'me', text: 'mañana sí', at: 0 }, { role: 'mentax', text: 'vale', at: 0 }], createdAt: 0, updatedAt: 0 }
    const d = goalCheckDays({ from: '2026-12-14', to: '2026-12-16', tasks: [task], completions: [{ id: 't1|2026-12-14', taskId: 't1', date: '2026-12-14', at: 0 }], nights: [night] })
    assert.equal(d.length, 3)
    assert.deepEqual(d[0].tareas, [{ tarea: 'Entrenar', hecha: true }])
    assert.equal(d[1].noche, 'Hoy no he entrenado')
    assert.deepEqual(d[1].chat, ['mañana sí'])
    assert.equal(hasData(goalCheckDays({ from: '2026-12-14', to: '2026-12-15', tasks: [], completions: [], nights: [] })), false)
  })

  it('la petición se valida y el prompt prohíbe inventar', () => {
    const persona = { nombre: 'A', edad: 15, directo: 4, areas: [], levanta: '7', acuesta: '23' }
    assert.ok(parseAIRequest({ task: 'goalCheck', input: { persona, objetivo: 'Entrenar 3 días', dias: days } }))
    assert.equal(parseAIRequest({ task: 'goalCheck', input: { persona, objetivo: '', dias: days } }), null)
    const p = goalCheckPrompt({ persona, objetivo: 'Entrenar 3 días', marcado: true, hoy: '2026-12-15', quedan: 5, dias: days })
    assert.match(p.system, /NO TE INVENTES NADA/)
    assert.match(p.user, /he ido al gimnasio con Marcos/)
  })
})
