import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { addNightChat, clearAll, db, saveMe, saveMemory, saveNightMood, saveNightReply, saveNightText, saveTask } from '../store/db'
import { askNight, askNightChat, askWeek, checkWeekGoal, ensureCookie, ensurePrompts, refinePlan, refreshInsights, rememberNight } from './client'
import { nightChatPrompt, nightPrompt } from './prompts'
import type { AIRequestBody, NightChatInput, NightInput } from './contract'

const TODAY = '2026-12-22'
const TEXT = 'Hoy me desperte y luego de desayunar la mayoría de tiempo trabaje en mis proyectos mucho tiempo algo positivo, aunque que creo que al igual tuve que hablar mas con el abuelo en algunos momentos'
const realFetch = globalThis.fetch
let sent: AIRequestBody[] = []

const reply = (ayuda: string | null = null) => ({ mensaje: 'Vale.', pregunta: null, frase: 'Una frase de antes.', animo: 3 as const, ayuda, createdAt: 1 })

describe('la noche solo recuerda lo que viene a cuento (caso real 2026-12-23)', () => {
  beforeEach(async () => {
    await clearAll()
    sent = []
    globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as AIRequestBody
      sent.push(body)
      const data = body.task === 'memory' ? { nuevos: [], cambiar: [], quitar: [], estilo: null } : { mensaje: 'Hola.', pregunta: null, frase: 'Sigue.', animo: 4, ayuda: null, ajuste: 0 }
      return Response.json({ ok: true, data })
    }) as typeof fetch
    await saveMe({ name: 'Leo', age: 15, wake: '07:30', sleep: '23:30', areas: ['sport', 'people'] })
    await saveMemory({ updatedAt: 1, items: [
      { id: 'm1', kind: 'preocupacion', text: 'Siente que sus amigos no le respetan', since: '2026-12-10' },
      { id: 'm2', kind: 'persona', text: 'Su abuelo vive con ellos', since: '2026-12-01' },
    ] })
    await saveNightText('2026-12-20', 'Mis amigos no me respetan y le dije a un compañero que parara.', 5)
    await saveNightReply('2026-12-20', reply())
    // Hace meses, muy por detrás de las últimas noches.
    await saveNightText('2026-09-22', 'Mi abuelo me contó historias de cuando era joven. Mis amigos pasaron de mí.', 5)
    await saveNightText(TODAY, TEXT, 5)
  })
  afterEach(() => {
    globalThis.fetch = realFetch
  })

  const nightInput = () => sent.find((b) => b.task === 'night')?.input as NightInput

  it('a la IA no le llega nada de los amigos, y sí lo del abuelo aunque sea de hace meses', async () => {
    await askNight(TODAY)
    const input = nightInput()
    assert.doesNotMatch(JSON.stringify(input), /amigos|respetan|compañero/)
    assert.deepEqual(input.anteriores.map((n) => [n.texto, n.cuando]), [['Mi abuelo me contó historias de cuando era joven.', 'hace 3 meses']])
    assert.deepEqual(input.persona.memoria, ['[persona] Su abuelo vive con ellos (lo contó hace 3 semanas)'])
    const { user } = nightPrompt(input)
    assert.ok(user.indexOf('RECUERDOS DE OTROS DÍAS') < user.indexOf('LO QUE ESCRIBE AHORA'))
    assert.doesNotMatch(user, /ninguno\)|no se comprometió|sin elegir/, 'lo filtrado no se cuenta como que no existe')
  })

  it('si en el chat habla de sus amigos, entonces sí los recuerda', async () => {
    await saveNightReply(TODAY, reply())
    await addNightChat(TODAY, { role: 'mentax', text: 'Cuéntame más.' })
    await askNightChat(TODAY, 'También he estado con mis amigos')
    const input = sent.find((b) => b.task === 'nightChat')?.input as NightChatInput
    assert.ok(input.anteriores?.some((n) => /no me respetan/.test(n.texto)))
    assert.match(nightChatPrompt(input).system, /no me respetan/)
  })

  it('si hace poco contó algo serio, avisa a la IA para el tono sin darle los detalles', async () => {
    await saveNightReply('2026-12-20', reply('Llama al 024.'))
    await askNight(TODAY)
    assert.equal(nightInput().delicado, 'hace 2 días')
    assert.match(nightPrompt(nightInput()).user, /CUIDADO: hace 2 días contó algo serio/)
    assert.equal(await db.nights.count(), 3)
  })
})

describe('«Solo para mí» no llega a la IA por ningún camino', () => {
  const SECRET = 'zanahoria'
  const stats = { pct: 50, streak: 1, days: [], goalsDone: 0, goalsTotal: 0 }
  beforeEach(async () => {
    await clearAll()
    sent = []
    globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as AIRequestBody
      sent.push(body)
      const data: Partial<Record<AIRequestBody['task'], unknown>> = {
        night: { mensaje: 'Hola.', pregunta: null, frase: 'Sigue.', animo: 4, ayuda: null, ajuste: 0 },
        memory: { nuevos: [], cambiar: [], quitar: [], estilo: null },
        prompts: { preguntas: ['¿Una?', '¿Dos?'] },
        cookie: { frase: 'Hoy sí.' },
        week: { comentario: 'Bien.', frase: 'Sigue.', ayuda: null },
        insights: { virtudes: [], mejorar: [], patrones: [], directo: 4 },
        goalCheck: { veredicto: 'sinDatos', explicacion: '', pruebas: [] },
        plan: { tareas: [] },
      }
      return Response.json({ ok: true, data: data[body.task] })
    }) as typeof fetch
    await saveMe({ name: 'Leo', age: 15, wake: '07:30', sleep: '23:30', areas: ['sport', 'people'] })
    for (const [i, date] of ['2026-12-18', '2026-12-19', '2026-12-20'].entries()) await saveNightText(date, `El entreno ha ido bien, día ${i}.`, 0)
    // Ayer: una entrada compartida y otra privada, del mismo tema.
    await saveNightText('2026-12-21', `El entreno con ${SECRET} ha sido un desastre.`, 0, { private: true })
    await saveNightText('2026-12-21', 'El entreno, mejor de lo que pensaba.', 0, { newEntry: true })
    // Hoy: la de antes, privada; la de ahora, compartida.
    await saveNightText(TODAY, `Antes del entreno, ${SECRET}.`, 0, { private: true })
  })
  afterEach(() => {
    globalThis.fetch = realFetch
  })

  it('ni contestar, ni el chat, ni la memoria la envían si la entrada es privada', async () => {
    await assert.rejects(askNight(TODAY), /solo para ti/)
    await assert.rejects(askNightChat(TODAY, 'hola'), /solo para ti/)
    await rememberNight(TODAY)
    assert.equal(sent.length, 0)
  })

  it('tampoco sale como recuerdo ni en las demás tareas', async () => {
    await saveNightText(TODAY, 'El entreno de hoy, bien.', 0, { newEntry: true })
    await askNight(TODAY)
    await rememberNight(TODAY)
    await ensurePrompts('2026-12-23')
    await ensureCookie(TODAY)
    await askWeek('2026-12-21', 'Creo que bien', stats)
    await refreshInsights(TODAY)
    await checkWeekGoal('2026-12-14', { id: 'g', text: 'Entrenar', done: false }, TODAY)
    await saveTask({ title: 'Entrenar', desc: '', moment: 'afternoon', days: [false, false, false, false, false, false, false], once: TODAY }, TODAY)
    await db.tasks.toCollection().modify({ origin: 'mentax', area: 'sport' })
    await refinePlan(TODAY)
    const tasks = new Set(sent.map((b) => b.task))
    for (const t of ['night', 'memory', 'prompts', 'cookie', 'week', 'insights', 'goalCheck', 'plan'] as const) assert.ok(tasks.has(t), `se ha probado ${t}`)
    for (const body of sent) assert.doesNotMatch(JSON.stringify(body), new RegExp(SECRET), body.task)
    assert.match(JSON.stringify(sent.find((b) => b.task === 'week')), /mejor de lo que pensaba/, 'lo compartido de ese día sí va')
  })

  it('le llega cómo dice que le ha ido y las preguntas que siguió', async () => {
    await saveNightMood('2026-12-20', 2, ['enfado'])
    await saveNightText('2026-12-20', 'Me han quitado del equipo titular y nadie me ha dicho por qué.', 0, { prompt: '¿Qué te ha pasado hoy?', guide: ['¿Qué fue exactamente lo que te molestó?'] })
    await askNight('2026-12-20')
    const input = sent.find((b) => b.task === 'night')?.input as NightInput
    assert.deepEqual([input.animoDicho, input.sentimientos, input.minutos], [2, ['enfado'], 2])
    const { user, system } = nightPrompt(input)
    assert.match(user, /regular \(2 de 5\)\. Lo que ha sentido: enfado/)
    assert.match(user, /¿Qué te ha pasado hoy\? → ¿Qué fue exactamente lo que te molestó\?/)
    assert.match(system, /CÓMO AYUDA ESCRIBIR/)
    assert.doesNotMatch(nightPrompt({ ...input, texto: 'me quiero morir' }).system, /CÓMO AYUDA ESCRIBIR/, 'con riesgo, solo las reglas de riesgo')
  })
})
