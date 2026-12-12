/**
 * POST /api/ai — único punto de contacto con la IA. Recibe el contexto mínimo de una tarea, llama al
 * proveedor gratuito (Cloudflare → Groq → AI Gateway) y devuelve la salida ya limpia. No guarda nada.
 */
import { NextResponse } from 'next/server'
import { cleanChat, cleanCookie, cleanGoalIdeas, cleanInsights, cleanVisionRead, cleanMemory, cleanNight, cleanPlan, cleanWeek, cleanWeekGoals, MAX_BODY_BYTES, parseAIRequest, type AIErrorCode, type AIResponse } from '@/lib/ai/contract'
import { AICallError, readAIConfig, runAI } from '@/lib/ai/cloudflare'
import { cookiePrompt, goalIdeasPrompt, insightsPrompt, visionReadPrompt, memoryPrompt, planPrompt, nightChatPrompt, nightPrompt, weekGoalsPrompt, weekPrompt } from '@/lib/ai/prompts'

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

export async function POST(request: Request) {
  const config = readAIConfig()
  if (!config) return fail('not-configured', 503)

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

  try {
    let data: unknown
    if (body.task === 'night') data = cleanNight(await runAI(config, nightPrompt(body.input)))
    else if (body.task === 'nightChat') data = cleanChat(await runAI(config, nightChatPrompt(body.input)))
    else if (body.task === 'cookie') data = cleanCookie(await runAI(config, cookiePrompt(body.input), fetch, 15_000))
    else if (body.task === 'week') data = cleanWeek(await runAI(config, weekPrompt(body.input)))
    else if (body.task === 'weekGoals') data = cleanWeekGoals(await runAI(config, weekGoalsPrompt(body.input)))
    else if (body.task === 'goalIdeas') data = cleanGoalIdeas(await runAI(config, goalIdeasPrompt(body.input), fetch, 25_000))
    else if (body.task === 'visionRead') data = cleanVisionRead(await runAI(config, visionReadPrompt(body.input), fetch, 25_000))
    else if (body.task === 'memory') data = cleanMemory(await runAI(config, memoryPrompt(body.input), fetch, 20_000), body.input.actual.map((i) => i.id))
    else if (body.task === 'plan') data = cleanPlan(await runAI(config, planPrompt(body.input), fetch, 25_000), body.input.propuestas.map((p) => p.id))
    else data = cleanInsights(await runAI(config, insightsPrompt(body.input)))
    if (!data) return fail('failed', 502)
    return NextResponse.json<AIResponse<unknown>>({ ok: true, data })
  } catch (error) {
    if (error instanceof AICallError) {
      console.error(`[mentax/ai] ${body.task}: ${error.message}`)
      return fail(error.kind, error.kind === 'rate-limit' ? 429 : 502)
    }
    console.error(`[mentax/ai] ${body.task}: error inesperado`)
    return fail('failed', 500)
  }
}
