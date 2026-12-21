/**
 * POST /api/ai — único punto de contacto con la IA. Recibe el contexto mínimo de una tarea, llama a los
 * proveedores gratuitos en cadena (Cloudflare → Groq; AI Gateway solo si no hay ninguno) y devuelve la salida
 * ya limpia. Si uno da límite de uso, falla o devuelve algo inservible, prueba el siguiente. No guarda nada.
 *
 * Solo atiende a la propia app (misma procedencia): así nadie puede usar las claves desde otra web. No es una
 * autenticación (un script puede falsear la cabecera), pero frena el uso desde navegadores ajenos.
 * Además hace falta acceso (D-036 de AXIS): sesión de Google y suscripción de Whop (Mentax o el Pack), o estar
 * en la lista blanca. Sin acceso responde 401/403 sin llamar a ninguna IA (`withAccess`).
 * La cabecera `x-mentax-provider` dice qué proveedor contestó (para revisar límites; no lleva datos).
 */
import { NextResponse } from 'next/server'
import { cleanChat, cleanCookie, cleanPrompts, cleanGoalCheck, cleanGoalIdeas, cleanInsights, cleanMemory, cleanVisionRead, cleanNight, cleanPlan, cleanWeek, cleanWeekGoals, MAX_BODY_BYTES, parseAIRequest, type AIErrorCode, type AIRequestBody, type AIResponse } from '@/lib/ai/contract'
import { AICallError, readAIConfigs, runAI, type AIConfig } from '@/lib/ai/cloudflare'
import { sameOrigin } from '@/lib/ai/origin'
import { withAccess } from '@/lib/access/server'
import { cookiePrompt, journalPromptsPrompt, goalCheckPrompt, goalIdeasPrompt, insightsPrompt, memoryPrompt, visionReadPrompt, planPrompt, nightChatPrompt, nightPrompt, weekGoalsPrompt, weekPrompt } from '@/lib/ai/prompts'

export const runtime = 'nodejs'
export const maxDuration = 60

// Límite sencillo por IP y por instancia, para frenar abusos de la clave.
const WINDOW_MS = 10 * 60_000
const MAX_REQUESTS = 40
const hits = new Map<string, number[]>()

function limited(ip: string, now: number): boolean {
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS)
  recent.push(now)
  hits.set(ip, recent)
  if (hits.size > 5000) hits.clear()
  return recent.length > MAX_REQUESTS
}

const fail = (error: AIErrorCode, status: number) => NextResponse.json<AIResponse<never>>({ ok: false, error }, { status })

/** Una tarea con un proveedor: la salida ya limpia, o null si no sirve. */
async function runTask(config: AIConfig, body: AIRequestBody): Promise<unknown> {
  if (body.task === 'night') return cleanNight(await runAI(config, nightPrompt(body.input)))
  if (body.task === 'nightChat') return cleanChat(await runAI(config, nightChatPrompt(body.input)))
  if (body.task === 'cookie') return cleanCookie(await runAI(config, cookiePrompt(body.input), fetch, 15_000))
  if (body.task === 'week') return cleanWeek(await runAI(config, weekPrompt(body.input)))
  if (body.task === 'weekGoals') return cleanWeekGoals(await runAI(config, weekGoalsPrompt(body.input)))
  if (body.task === 'goalIdeas') return cleanGoalIdeas(await runAI(config, goalIdeasPrompt(body.input), fetch, 25_000))
  if (body.task === 'visionRead') return cleanVisionRead(await runAI(config, visionReadPrompt(body.input), fetch, 25_000))
  if (body.task === 'memory') return cleanMemory(await runAI(config, memoryPrompt(body.input), fetch, 20_000), body.input.actual.map((i) => i.id))
  if (body.task === 'goalCheck') return cleanGoalCheck(await runAI(config, goalCheckPrompt(body.input)), body.input)
  if (body.task === 'prompts') return cleanPrompts(await runAI(config, journalPromptsPrompt(body.input), fetch, 20_000))
  if (body.task === 'plan') return cleanPlan(await runAI(config, planPrompt(body.input), fetch, 25_000), body.input.propuestas.map((p) => p.id))
  return cleanInsights(await runAI(config, insightsPrompt(body.input)))
}

export async function POST(request: Request) {
  const configs = readAIConfigs()
  if (!configs.length) return fail('not-configured', 503)
  if (!sameOrigin(request.headers)) return fail('bad-request', 403)
  return withAccess(request, () => answer(request))
}

async function answer(request: Request): Promise<Response> {
  const configs = readAIConfigs()
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'local'
  if (limited(ip, Date.now())) return fail('rate-limit', 429)

  const text = await request.text()
  if (text.length > MAX_BODY_BYTES) return fail('bad-request', 413)
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return fail('bad-request', 400)
  }
  const body = parseAIRequest(raw)
  if (!body) return fail('bad-request', 400)

  let rateLimited = false
  for (const config of configs) {
    try {
      const data = await runTask(config, body)
      if (data) return NextResponse.json<AIResponse<unknown>>({ ok: true, data }, { headers: { 'x-mentax-provider': config.provider } })
      console.error(`[mentax/ai] ${body.task}: ${config.provider}: salida inservible`)
    } catch (error) {
      if (error instanceof AICallError) {
        if (error.kind === 'rate-limit') rateLimited = true
        console.error(`[mentax/ai] ${body.task}: ${error.message}`)
      } else console.error(`[mentax/ai] ${body.task}: ${config.provider}: error inesperado`)
    }
  }
  return rateLimited ? fail('rate-limit', 429) : fail('failed', 502)
}
