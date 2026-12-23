import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { addNightChat, clearAll, db, saveMe, saveMemory, saveNightReply, saveNightText } from '../store/db'
import { askNight, askNightChat } from './client'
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
