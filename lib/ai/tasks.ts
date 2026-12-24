/** Qué se le pide a la IA en cada tarea, y la versión que cabe en el respaldo. Solo servidor. */
import type { AIRequestBody } from './contract'
import { cookiePrompt, goalCheckPrompt, goalIdeasPrompt, insightsPrompt, journalPromptsPrompt, memoryPrompt, nightChatPrompt, nightPrompt, planPrompt, visionReadPrompt, weekGoalsPrompt, weekPrompt, type PromptSpec } from './prompts'

export function specOf(body: AIRequestBody): PromptSpec {
  switch (body.task) {
    case 'night': return nightPrompt(body.input)
    case 'nightChat': return nightChatPrompt(body.input)
    case 'cookie': return cookiePrompt(body.input)
    case 'week': return weekPrompt(body.input)
    case 'weekGoals': return weekGoalsPrompt(body.input)
    case 'goalIdeas': return goalIdeasPrompt(body.input)
    case 'visionRead': return visionReadPrompt(body.input)
    case 'memory': return memoryPrompt(body.input)
    case 'goalCheck': return goalCheckPrompt(body.input)
    case 'prompts': return journalPromptsPrompt(body.input)
    case 'plan': return planPrompt(body.input)
    case 'insights': return insightsPrompt(body.input)
  }
}

/** Groq gratuito: 8.000 tokens por minuto, contando la petición Y el tope de salida. Lo que pasa, da error 413. */
export const GROQ_TOKENS = 7_900
/** Lo mínimo para que gpt-oss razone sin quedarse sin sitio para contestar. */
export const MIN_REASONING = 900
const CHARS_PER_TOKEN = 3.6

export const promptTokens = (s: PromptSpec): number =>
  Math.ceil((s.system.length + s.user.length + (s.history ?? []).reduce((t, m) => t + m.content.length, 0) + JSON.stringify(s.schema).length) / CHARS_PER_TOKEN)

/** Cuánto puede razonar: lo que pide la tarea, o lo que quede libre. */
export function reasoningRoom(spec: PromptSpec): number {
  const wanted = spec.reasoning === 'medium' ? 3_000 : 1_500
  return Math.max(MIN_REASONING, Math.min(wanted, GROQ_TOKENS - promptTokens(spec) - spec.maxOutputTokens))
}

export const fitsGroq = (spec: PromptSpec): boolean => promptTokens(spec) + spec.maxOutputTokens + MIN_REASONING <= GROQ_TOKENS

const cut = (t: string, max: number) => (t.length <= max ? t : `${t.slice(0, max).replace(/\s+\S*$/, '')}…`)

/**
 * Lo que gpt-oss hacía mal con reflexiones reales (prueba del 2026-12-24): con «ha vuelto a pasar lo de siempre» dio por
 * hecho que era estudiar, sonaba a manual y marcaba el género. Va al final, donde más caso hace.
 */
const GROQ_VOICE = `
Antes de responder, revisa tu texto:
- Si no dice qué ha pasado («lo de siempre», «lo mismo», «bien»), no lo supongas ni des consejos: pregúntaselo, en pocas palabras.
- Fuera «Entiendo que…», «Parece que…», «Quizá sea útil…» y los consejos de manual (bloques de diez minutos, respirar antes de contestar). Frases cortas, con palabras de todos los días.
- Ninguna palabra que marque su género («atrapado», «agotado», «cómodo»).`

const withVoice = (spec: PromptSpec, task: AIRequestBody['task']): PromptSpec =>
  task === 'night' || task === 'nightChat' ? { ...spec, system: `${spec.system}${GROQ_VOICE}` } : spec

/**
 * La petición para Groq: si no cabe, acorta lo de OTROS días (noches, recuerdos y lo ya contestado hoy) por niveles.
 * Lo que la persona escribe ahora nunca se toca. Si ni así cabe, va la más corta.
 */
export function groqSpec(body: AIRequestBody): PromptSpec {
  let spec = withVoice(specOf(body), body.task)
  for (const [chars, count] of [[260, 14], [160, 10], [100, 6]]) {
    if (fitsGroq(spec)) break
    const input = { ...body.input } as Record<string, unknown>
    for (const key of ['noches', 'anteriores', 'antesHoy'] as const) {
      const list = input[key]
      if (!Array.isArray(list)) continue
      // `antesHoy` va de antigua a nueva; las noches, de nueva a antigua.
      const kept = key === 'antesHoy' ? list.slice(-count) : list.slice(0, count)
      input[key] = kept.map((n: { texto: string; respuesta?: string }) => ({ ...n, texto: cut(n.texto, chars), ...(n.respuesta ? { respuesta: cut(n.respuesta, chars) } : {}) }))
    }
    spec = withVoice(specOf({ ...body, input } as unknown as AIRequestBody), body.task)
  }
  return spec
}

/** Lo que se espera delante de la pantalla: aquí se nota cada segundo. */
const WAITING: ReadonlySet<AIRequestBody['task']> = new Set(['night', 'nightChat', 'cookie', 'prompts'])

/**
 * Cuánto se espera a un proveedor. Con la IA real (2026-12-24), Cloudflare contestó casi siempre en 2-7 s, pero
 * 3 de 15 veces se quedó colgado más de 30: si detrás hay otro, se corta antes y contesta él.
 */
export function waitFor(task: AIRequestBody['task'], ms: number, hasReserve: boolean): number {
  return hasReserve ? Math.min(ms, WAITING.has(task) ? 14_000 : 20_000) : ms
}
