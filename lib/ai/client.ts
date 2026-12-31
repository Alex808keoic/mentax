/**
 * Lado cliente de la IA: reúne el contexto desde la base local, llama a /api/ai y guarda el resultado.
 * Sin IA (sin conexión o si falla), Mentax sigue funcionando: lo escrito ya está guardado y la galleta usa
 * las frases locales.
 */
import { addDays, dayKey, weekDays, weekStart } from '../dates'
import { AREA_LABEL, HORIZON_LABEL, MOMENT_LABEL, type DayKey, type GoalCheck, type Insights, type Me, type Night, type WeekGoal, type WeekStats } from '../model'
import { completionId, DAY_NAME, dayProgress, streak, tasksOn, weekdayIndex } from '../plan/schedule'
import { goalCheckDays, hasData, NO_DATA_TEXT } from '../plan/goal-check'
import { currentWeekGoals, paceOf, PACE_TEXT, timeLeft } from '../plan/review'
import { weekdayAverages } from '../plan/week'
import { cookieTheme, localPhrase } from '../plan/phrases'
import { formatHours, type ScreenState } from '../plan/screen'
import { doneToday, isStudent, studyTitle, whenText, type StudyState } from '../plan/study'
import { studyForDay } from '../plan/exam-boxes'
import { profileLines } from '../plan/profile'
import { habitRates, pastPromises, weekAgenda } from '../plan/agenda'
import { signalsOf } from '../plan/day-facts'
import { busyOn, nowMinutes, toClock } from '../plan/dayplan'
import { daysBetween } from '../plan/feedback'
import { planProblem, type PlanCheck } from '../plan/plan-check'
import { goalPressure, WEEK_TEMPLATE } from '../plan/proposals'
import { sanitizeBusy } from '../store/sanitize'
import { isLateNight } from '../plan/night-day'
import { dayMood, dayText, isOwnQuestion, localPrompts, replyLength, sharedEntries, usedPrompts } from '../plan/journal'
import { ideasDue, ideasKey, MAX_VISION, mergeIdeas, normalize, readFits, type GoalIdea, type VisionRead } from '../plan/vision'
import { relatedPart, relatedTo, whenTold } from '../plan/recall'
import { applyMemoryUpdate, EMPTY_MEMORY, memoryLines, type MemoryUpdate } from '../plan/memory'
import { extraFor, linkedTasksOn, withoutCovered, type Links } from '../plan/links'
import { factsFor, getRejections, patternsFor, BUSY_KEY, addNightChat, applyPlanTitles, db, saveWeekGoalCheck, getGoalIdeas, getMe, getVisionRead, saveGoalIdeas, saveVisionRead, getMemory, saveMemory, saveCookie, saveInsights, saveNightReply, setDirectness } from '../store/db'
import { ecosystemToken } from '../ecosystem/client'
import type { AIErrorCode, AIRequestBody, AIResponse, ChatResult, GoalCheckResult, PlanProposal, PlanResult, InsightsContext, NightResult, PastNight, PersonContext, RoutineContext, WeekGoalsResult, WeekResult, WeekStatsContext } from './contract'

export class AIUnavailableError extends Error {
  constructor(
    readonly code: AIErrorCode,
    message: string = AI_ERROR_MESSAGE[code],
  ) {
    super(message)
  }
}

export const AI_OFFLINE_MESSAGE = 'Sin conexión. Lo que has escrito ya está guardado: Mentax te contestará cuando vuelva internet.'

export const AI_ERROR_MESSAGE: Record<AIErrorCode, string> = {
  'not-configured': 'La IA de Mentax todavía no está activada en esta versión. Lo que escribes se guarda igual.',
  'rate-limit': 'Muchas peticiones seguidas. Espera unos minutos y vuelve a intentarlo.',
  'bad-request': 'No se ha podido preparar la petición a la IA.',
  failed: 'Mentax no ha podido contestar ahora mismo. Inténtalo otra vez en un momento.',
  'no-access': 'La IA de Mentax necesita una suscripción activa. Lo que escribes se guarda igual.',
}

// Si el servidor no tiene IA configurada, no se vuelve a preguntar en esta sesión.
let notConfigured = false

const online = () => typeof navigator === 'undefined' || navigator.onLine !== false

async function callAI<T>(body: AIRequestBody, timeoutMs = 55_000): Promise<T> {
  if (notConfigured) throw new AIUnavailableError('not-configured')
  if (!online()) throw new AIUnavailableError('failed', AI_OFFLINE_MESSAGE)
  // El servidor pide la sesión de Google (D-036 de AXIS): sin ella, o sin suscripción, no llama a la IA.
  const token = await ecosystemToken().catch(() => null)
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (token) headers.authorization = `Bearer ${token}`
  let res: Response
  try {
    res = await fetch('/api/ai', { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) })
  } catch {
    throw new AIUnavailableError('failed', online() ? AI_ERROR_MESSAGE.failed : AI_OFFLINE_MESSAGE)
  }
  const json = (await res.json().catch(() => null)) as AIResponse<T> | null
  if (!json) throw new AIUnavailableError('failed')
  // `withAccess` contesta `{ error: 'NO_ACCESS', access }` (401 sin sesión, 403 sin suscripción).
  if ((json as { error?: unknown }).error === 'NO_ACCESS') throw new AIUnavailableError('no-access')
  if (!json.ok) {
    if (json.error === 'not-configured') notConfigured = true
    throw new AIUnavailableError(json.error)
  }
  return json.data
}

const clip = (text: string, max: number) => {
  const t = text.trim().replace(/\s+/g, ' ')
  return t.length > max ? `${t.slice(0, max)}…` : t
}

// ── Contexto ────────────────────────────────────────────

export function personOf(me: Me): PersonContext {
  const sobre = profileLines(me)
  const vida = me.vision?.trim()
  return { nombre: me.name, edad: me.age, directo: me.directness, areas: me.areas.map((a) => AREA_LABEL[a]), levanta: me.wake, acuesta: me.sleep, ...(vida ? { vida: clip(vida, MAX_VISION) } : {}), ...(sobre.length ? { sobre } : {}) }
}

/** La persona con lo que Mentax recuerda de ella, cómo escribe y lo que vio en la vida que quiere. */
async function personNow(me: Me, date: DayKey = dayKey()): Promise<PersonContext> {
  const [memory, read] = await Promise.all([getMemory(), getVisionRead()])
  const memoria = memoryLines(memory, date)
  const lectura = readFits(read, me.vision) ? { texto: read.text, valores: read.values, nota: read.note } : undefined
  return { ...personOf(me), ...(memoria.length ? { memoria } : {}), ...(memory?.style ? { estilo: memory.style } : {}), ...(lectura ? { lectura } : {}) }
}

async function requireMe(): Promise<Me> {
  const me = await getMe()
  if (!me) throw new AIUnavailableError('bad-request')
  return me
}

async function routineOf(today: DayKey): Promise<RoutineContext> {
  const [tasks, completions, logs, objectives, reviews, night, linksRow, screenRow, studyRow] = await Promise.all([db.tasks.toArray(), db.completions.toArray(), db.days.toArray(), db.objectives.toArray(), db.reviews.toArray(), db.nights.get(today), db.settings.get('links'), db.settings.get('screen'), db.settings.get('study')])
  const boxes = await db.boxes.toArray()
  const study = studyRow?.value as StudyState | undefined
  const screen = screenRow?.value as ScreenState | undefined
  const links = linksRow?.value as Links | undefined
  const done = new Set(completions.map((c) => c.id))
  const byDate = new Map(logs.map((l) => [l.date, l]))
  const semana = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6)).map((d) => {
    if (d === today) return dayProgress(withoutCovered(tasks, links, today), completions, today, extraFor(today, !!night?.text.trim(), links)).pct
    const log = byDate.get(d)
    return log && log.total > 0 ? Math.round((log.done / log.total) * 100) : null
  })
  return {
    hoy: [...tasksOn(withoutCovered(tasks, links, today), today).map((t) => ({ tarea: t.title, hecha: done.has(completionId(t.id, today)) })), ...linkedTasksOn(links, today).map((t) => ({ tarea: `${t.title} (en ${t.app === 'axthletics' ? 'Axthletics' : 'Finax'})`, hecha: t.done })), ...studyForDay(study, today, boxes).map((i) => ({ tarea: `${studyTitle(i, today)} (${i.kind === 'exam' ? 'examen' : 'para'} ${whenText(i.due, today)})`, hecha: doneToday(i, today) }))],
    semana,
    racha: streak(logs, today),
    objetivos: objectives
      .filter((o) => o.status === 'active')
      .slice(0, 8)
      .map((o) => {
        const pace = paceOf(o, today)
        const avance = o.kind === 'count' ? `${o.current ?? 0} de ${o.target}${pace !== 'none' ? `, ${PACE_TEXT[pace]}` : ''}` : o.due ? timeLeft(o.due, today) : undefined
        return { titulo: clip(o.title, 100), plazo: `plazo ${HORIZON_LABEL[o.horizon].toLowerCase()}`, ...(avance ? { avance } : {}) }
      }),
    semanaObjetivos: currentWeekGoals(today, reviews).map((g) => ({ texto: clip(g.text, 90), hecho: g.done })),
    ...(screen
      ? {
          movil: {
            limite: formatHours(screen.limit),
            meta: formatHours(screen.goal),
            dias: Object.keys(screen.logs).filter((d) => d > addDays(today, -7) && d <= today).sort().map((d) => ({ dia: d, horas: formatHours(screen.logs[d]), cumplido: screen.logs[d] <= screen.limit })),
          },
        }
      : {}),
  }
}

/** Si ese día hay algo que la IA pueda leer: lo que es solo para la persona no sale nunca del dispositivo hacia la IA. */
const readable = (n: Night) => !!dayText(n)

function pastOf(n: Night, max = 420): PastNight {
  const animo = dayMood(n)
  return { fecha: n.date, texto: clip(dayText(n), max), ...(animo ? { animo } : {}), ...(n.reply?.frase ? { frase: n.reply.frase } : {}) }
}

/** Lo que sabe de cómo es: lo que ha visto la IA y, delante, lo que la app ha medido en sus días. */
async function insightsContext(measured = true): Promise<InsightsContext | undefined> {
  const [row, own] = await Promise.all([db.settings.get('insights'), measured ? measuredPatterns() : []])
  const i = row?.value as Insights | undefined
  if (!i) return own.length ? { virtudes: [], mejorar: [], patrones: own } : undefined
  return { virtudes: i.virtudes.map((t) => t.titulo), mejorar: i.mejorar.map((t) => t.titulo), patrones: [...own, ...i.patrones.slice(0, 3)] }
}

const measuredPatterns = async (today: DayKey = dayKey()): Promise<string[]> => (await patternsFor(today)).patterns.slice(0, 3).map((p) => p.text)

const weekdayOf = (date: DayKey) => DAY_NAME[(new Date(`${date}T12:00:00`).getDay() + 6) % 7]

/**
 * Lo que la IA recibe para contestar a una reflexión: de lo que sabe de la persona, solo lo que tiene que ver con
 * lo que escribe ahora. Las noches se buscan en todo el historial, no solo en las últimas.
 */
async function recallFor(me: Me, date: DayKey, now: string) {
  const [persona, rutina, perfil, before] = await Promise.all([personNow(me, date), routineOf(date), insightsContext(), db.nights.where('date').below(date).reverse().toArray()])
  const past = before.filter(readable)
  const serious = past.find((n) => n.date >= addDays(date, -14) && (n.reply?.ayuda || n.entries?.some((e) => e.reply?.ayuda)))
  // Sin las preguntas guía: sus palabras no las escribió la persona.
  const written = (n: Night) => sharedEntries(n).map((e) => e.text).join('\n')
  const same = (list: readonly string[]) => relatedTo(now, list, (t) => t)
  const { sobre, memoria, ...core } = persona
  const about = same(sobre ?? [])
  const remembered = same(memoria ?? []).slice(0, 8)
  return {
    persona: { ...core, areas: same(core.areas), ...(about.length ? { sobre: about } : {}), ...(remembered.length ? { memoria: remembered } : {}) } satisfies PersonContext,
    rutina: {
      ...rutina,
      hoy: relatedTo(now, rutina.hoy, (t) => t.tarea),
      objetivos: relatedTo(now, rutina.objetivos, (o) => o.titulo),
      semanaObjetivos: relatedTo(now, rutina.semanaObjetivos, (g) => g.texto),
      ...(rutina.movil && !same(['móvil']).length ? { movil: undefined } : {}),
    } satisfies RoutineContext,
    perfil: perfil && { virtudes: same(perfil.virtudes), mejorar: same(perfil.mejorar), patrones: same(perfil.patrones) },
    anteriores: relatedTo(now, past, written, 4).map((n): PastNight => {
      const animo = dayMood(n)
      return { fecha: n.date, cuando: whenTold(n.date, date), texto: clip(relatedPart(now, written(n)), 600), ...(animo ? { animo } : {}) }
    }),
    frasesAntes: past.map((n) => n.reply?.frase).filter((f): f is string => !!f).slice(0, 6),
    ...(serious ? { delicado: whenTold(serious.date, date) } : {}),
  }
}

// ── La noche ────────────────────────────────────────────

const PRIVATE_MESSAGE = 'Esta entrada es solo para ti: Mentax no la lee.'

/** Pide a Mentax que conteste a la reflexión de una noche y la guarda. Ajusta lo directa que es si hace falta. */
export async function askNight(date: DayKey): Promise<NightResult> {
  const [me, night] = await Promise.all([requireMe(), db.nights.get(date)])
  if (!night?.text.trim()) throw new AIUnavailableError('bad-request', 'Escribe algo primero.')
  if (night.private) throw new AIUnavailableError('bad-request', PRIVATE_MESSAGE)
  // Las preguntas de siempre no dicen de qué habla; la que eligió para ella, sí.
  const guide = isOwnQuestion(night.prompt) ? night.prompt : ''
  const asked = [night.prompt, ...(night.guide ?? [])].filter(Boolean).join(' → ')
  const before = (night.entries ?? []).filter((e) => !e.private).slice(-3)
  const recall = await recallFor(me, date, `${guide} ${night.text}`)
  const result = await callAI<NightResult>({
    task: 'night',
    input: {
      ...recall,
      diaSemana: weekdayOf(date),
      texto: clip(night.text, 6000),
      minutos: replyLength(night.text),
      ...(asked ? { guia: clip(asked, 400) } : {}),
      ...(night.mood ? { animoDicho: night.mood } : {}),
      ...(night.feelings?.length ? { sentimientos: night.feelings } : {}),
      ...(before.length ? { antesHoy: before.map((e) => ({ ...(e.prompt ? { guia: clip(e.prompt, 200) } : {}), texto: clip(e.text, 1200), ...(e.reply ? { respuesta: clip([e.reply.mensaje, e.reply.pregunta].filter(Boolean).join(' '), 600) } : {}) })) } : {}),
      ...(isLateNight(date) ? { tarde: true } : {}),
    },
  })
  await saveNightReply(date, { mensaje: result.mensaje, pregunta: result.pregunta, frase: result.frase, animo: result.animo, ayuda: result.ayuda, createdAt: Date.now() })
  if (result.ajuste !== 0) await setDirectness(me.directness + result.ajuste)
  scheduleMemory(date, 20_000)
  return result
}

/** Sigue hablando con Mentax después de su respuesta. Guarda tu mensaje antes de llamar (no se pierde). */
export async function askNightChat(date: DayKey, message: string): Promise<ChatResult> {
  const clean = message.trim()
  if (!clean) throw new AIUnavailableError('bad-request', 'Escribe algo primero.')
  if ((await db.nights.get(date))?.private) throw new AIUnavailableError('bad-request', PRIVATE_MESSAGE)
  await addNightChat(date, { role: 'me', text: clean })
  const [me, night] = await Promise.all([requireMe(), db.nights.get(date)])
  if (!night?.reply) throw new AIUnavailableError('bad-request')
  const history = night.chat.slice(0, -1).slice(-12)
  // Solo cuenta lo que ha escrito la persona, no lo que le dijo Mentax: así un tema colado no se alimenta solo.
  const mine = [night.text, ...history.filter((l) => l.role === 'me').map((l) => l.text), clean].join(' ')
  const { persona, rutina, anteriores, delicado } = await recallFor(me, date, mine)
  const result = await callAI<ChatResult>({
    task: 'nightChat',
    input: {
      persona,
      rutina,
      anteriores,
      ...(delicado ? { delicado } : {}),
      texto: clip(night.prompt ? `(${night.prompt}) ${night.text}` : night.text, 4000),
      respuesta: { mensaje: night.reply.mensaje, pregunta: night.reply.pregunta, frase: night.reply.frase },
      conversacion: history.map((l) => ({ quien: l.role === 'me' ? 'yo' : 'mentax', texto: clip(l.text, 800) })),
      mensaje: clip(clean, 1500),
    },
  })
  await addNightChat(date, { role: 'mentax', text: result.mensaje })
  if (result.ayuda && !night.reply.ayuda) await saveNightReply(date, { ...night.reply, ayuda: result.ayuda })
  scheduleMemory(date, 45_000)
  return result
}

/** Reintenta la respuesta de Mentax a tu último mensaje del chat (si falló al enviarlo). */
export async function retryNightChat(date: DayKey): Promise<ChatResult> {
  const night = await db.nights.get(date)
  const last = night?.chat[night.chat.length - 1]
  if (!night?.reply || !last || last.role !== 'me') throw new AIUnavailableError('bad-request')
  await db.nights.update(date, { chat: night.chat.slice(0, -1) })
  return askNightChat(date, last.text)
}

// ── Las preguntas guía (journaling) ─────────────────────

const promptsKey = (date: DayKey) => `mentax.prompts.${date}`
const promptRequests = new Map<DayKey, Promise<string[]>>()

/** Las preguntas guía del día ya guardadas en este dispositivo, o null. */
export function cachedPrompts(date: DayKey): string[] | null {
  try {
    const raw = window.localStorage.getItem(promptsKey(date))
    const list = raw ? (JSON.parse(raw) as unknown) : null
    return Array.isArray(list) && list.every((p) => typeof p === 'string') && list.length ? list : null
  } catch {
    return null
  }
}

/**
 * Las preguntas guía del día: hechas por la IA para esta persona si hay conexión; si no, del banco local (y se
 * vuelve a probar con la IA la próxima vez). Se guardan para que no cambien a lo largo del día.
 */
export function ensurePrompts(date: DayKey): Promise<string[]> {
  const cached = cachedPrompts(date)
  if (cached) return Promise.resolve(cached)
  const pending = promptRequests.get(date)
  if (pending) return pending
  const run = (async () => {
    const [me, nightsAll] = await Promise.all([getMe(), db.nights.toArray()])
    const used = usedPrompts(nightsAll)
    const fallback = localPrompts(date, me?.areas ?? [], used)
    if (!me) return fallback
    try {
      const previous = nightsAll.filter((n) => n.date < date && readable(n)).sort((x, y) => (x.date < y.date ? 1 : -1)).slice(0, 5)
      const result = await callAI<{ preguntas: string[] }>(
        { task: 'prompts', input: { persona: await personNow(me), diaSemana: weekdayOf(date), rutina: await routineOf(date), anteriores: previous.map((n) => pastOf(n, 300)), usadas: used.slice(0, 20).map((u) => clip(u, 160)), perfil: await insightsContext() } },
        20_000,
      )
      try {
        window.localStorage.setItem(promptsKey(date), JSON.stringify(result.preguntas))
      } catch {
        // Sin almacenamiento: se volverán a pedir la próxima vez.
      }
      return result.preguntas
    } catch {
      return fallback
    }
  })().finally(() => promptRequests.delete(date))
  promptRequests.set(date, run)
  return run
}

// ── La memoria ──────────────────────────────────────────

/**
 * La memoria no corre justo detrás de la respuesta: así no compite con ella por el límite de uso del proveedor
 * (auditoría 2026-12, F-IA-1). En el chat se espera a que acabe la conversación; si sales de la app antes, se
 * apunta en ese momento.
 */
const memoryTimers = new Map<DayKey, ReturnType<typeof setTimeout>>()
let memoryFlushReady = false

function scheduleMemory(date: DayKey, delayMs: number): void {
  if (typeof window === 'undefined') {
    void rememberNight(date)
    return
  }
  clearTimeout(memoryTimers.get(date))
  memoryTimers.set(date, setTimeout(() => {
    memoryTimers.delete(date)
    void rememberNight(date)
  }, delayMs))
  if (!memoryFlushReady) {
    memoryFlushReady = true
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'hidden') return
      for (const [d, timer] of memoryTimers) {
        clearTimeout(timer)
        memoryTimers.delete(d)
        void rememberNight(d)
      }
    })
  }
}

/**
 * Después de cada noche (y de cada mensaje del chat), Mentax apunta lo importante que has contado. Va en segundo
 * plano: si falla, no pasa nada (lo intentará la próxima vez) y no molesta.
 */
export async function rememberNight(date: DayKey): Promise<void> {
  try {
    const [me, night, memory] = await Promise.all([getMe(), db.nights.get(date), getMemory()])
    // Si mientras tanto pasó a ser solo para la persona, no se apunta nada.
    if (!me || !night?.text.trim() || night.private) return
    const current = memory ?? EMPTY_MEMORY
    const update = await callAI<MemoryUpdate>({
      task: 'memory',
      input: {
        persona: personOf(me),
        fecha: date,
        actual: current.items.map((i) => ({ id: i.id, tipo: i.kind, texto: i.text })),
        ...(current.style ? { estiloActual: current.style } : {}),
        texto: clip(night.text, 5000),
        chat: night.chat.filter((l) => l.role === 'me').slice(-8).map((l) => clip(l.text, 500)),
      },
    })
    await saveMemory(applyMemoryUpdate((await getMemory()) ?? EMPTY_MEMORY, update, date))
  } catch {
    // Sin memoria esta vez: no es grave.
  }
}

// ── La galleta ──────────────────────────────────────────

const cookieRequests = new Map<DayKey, Promise<void>>()

/**
 * Deja lista la frase de la galleta de hoy: hecha por la IA si hay conexión; si no, del banco local. Solo una
 * por día y nunca se cambia una vez creada.
 */
export function ensureCookie(today: DayKey = dayKey()): Promise<void> {
  const pending = cookieRequests.get(today)
  if (pending) return pending
  const run = (async () => {
    if (await db.cookies.get(today)) return
    const me = await getMe()
    if (!me) return
    let phrase: string | null = null
    try {
      const [tasks, objectives, lastNight, recent] = await Promise.all([db.tasks.toArray(), db.objectives.where('status').equals('active').toArray(), db.nights.get(addDays(today, -1)), db.cookies.orderBy('date').reverse().limit(14).toArray()])
      const result = await callAI<{ frase: string }>(
        {
          task: 'cookie',
          input: {
            persona: await personNow(me),
            diaSemana: weekdayOf(today),
            tareasHoy: tasksOn(tasks, today).map((t) => t.title).slice(0, 10),
            objetivos: objectives.map((o) => clip(o.title, 80)).slice(0, 6),
            ...(lastNight && readable(lastNight) ? { anoche: { resumen: clip(dayText(lastNight), 300), ...(dayMood(lastNight) ? { animo: dayMood(lastNight)! } : {}) } } : {}),
            frasesRecientes: recent.map((c) => c.phrase),
            tema: cookieTheme(today, me.name),
          },
        },
        15_000,
      )
      phrase = result.frase
    } catch {
      phrase = null
    }
    if (await db.cookies.get(today)) return
    await saveCookie(phrase ? { date: today, phrase, source: 'ai' } : { date: today, phrase: localPhrase(today, me.name), source: 'local' })
  })().finally(() => cookieRequests.delete(today))
  cookieRequests.set(today, run)
  return run
}

// ── El repaso del domingo ───────────────────────────────

export function statsContext(stats: WeekStats): WeekStatsContext {
  return {
    rutina: stats.pct,
    racha: stats.streak,
    dias: stats.days.map((d) => ({ dia: weekdayOf(d.date), pct: d.pct })),
    objetivosHechos: stats.goalsDone,
    objetivosTotal: stats.goalsTotal,
    ...(stats.best ? { masCumplido: `${stats.best.title} (${stats.best.done}/${stats.best.of})` } : {}),
    ...(stats.worst ? { masCostado: `${stats.worst.title} (${stats.worst.done}/${stats.worst.of})` } : {}),
  }
}

const weekLabel = (start: DayKey) => `del ${start} al ${addDays(start, 6)}`

export async function askWeek(start: DayKey, selfText: string, stats: WeekStats): Promise<WeekResult> {
  const me = await requireMe()
  const days = weekDays(start)
  const nights = (await db.nights.where('date').between(days[0], days[6], true, true).reverse().toArray()).filter(readable)
  const calculado = await measuredPatterns()
  return callAI<WeekResult>({ task: 'week', input: { persona: await personNow(me), semana: weekLabel(start), loQuePiensa: clip(selfText, 3000), datos: statsContext(stats), noches: nights.map((n) => pastOf(n, 300)), ...(calculado.length ? { calculado } : {}) } })
}

export async function askWeekGoals(start: DayKey, text: string, stats: WeekStats, comment?: string): Promise<WeekGoalsResult> {
  const me = await requireMe()
  const [studyRow, busyRow, reviews] = await Promise.all([db.settings.get('study'), db.settings.get(BUSY_KEY), db.reviews.toArray()])
  const agenda = weekAgenda(addDays(start, 7), studyRow?.value as StudyState | undefined, sanitizeBusy(busyRow?.value))
  const historial = pastPromises(reviews, start)
  return callAI<WeekGoalsResult>({ task: 'weekGoals', input: { persona: await personNow(me), semana: weekLabel(start), datos: statsContext(stats), ...(agenda.length ? { agenda } : {}), ...(historial.de ? { historial } : {}), ...(comment ? { comentarioSemana: clip(comment, 800) } : {}), texto: clip(text, 1500) } })
}

// ── ¿Lo he cumplido? ────────────────────────────────────

/**
 * Mentax mira tus noches y tu rutina de esta semana (de lunes a hoy) y dice si has cumplido un objetivo de la
 * semana, con pruebas. Sin noches ni rutina no pregunta a la IA: dice que no lo sabe. Guarda lo que dice.
 * `reviewWeek`: la semana del repaso en que se eligió el objetivo (la anterior a esta).
 */
export async function checkWeekGoal(reviewWeek: DayKey, goal: WeekGoal, today: DayKey = dayKey()): Promise<GoalCheck> {
  const me = await requireMe()
  const from = weekStart(today)
  const [tasks, completions, nights, linksRow, screenRow] = await Promise.all([db.tasks.toArray(), db.completions.where('date').between(from, today, true, true).toArray(), db.nights.where('date').between(from, today, true, true).toArray(), db.settings.get('links'), db.settings.get('screen')])
  const dias = goalCheckDays({ from, to: today, tasks, completions, nights, links: linksRow?.value as Links | undefined, screen: screenRow?.value as ScreenState | undefined })
  const quedan = 6 - weekdayIndex(today)
  let result: GoalCheckResult
  if (!hasData(dias)) result = { veredicto: 'sinDatos', explicacion: NO_DATA_TEXT, pruebas: [] }
  else {
    const { nombre, edad, directo, areas, levanta, acuesta } = personOf(me)
    result = await callAI<GoalCheckResult>({ task: 'goalCheck', input: { persona: { nombre, edad, directo, areas, levanta, acuesta }, objetivo: clip(goal.text, 120), marcado: goal.done, hoy: today, quedan, dias } })
  }
  const check: GoalCheck = { ...result, upTo: today, weekOver: quedan === 0, at: Date.now() }
  await saveWeekGoalCheck(reviewWeek, goal.id, check)
  return check
}

// ── Lo que Mentax ve en la vida que quieres ─────────────

/** Lee la visión de la persona y le dice un poco cómo es (sin guardar: el onboarding lo guarda al terminar). */
export async function readVision(persona: PersonContext): Promise<VisionRead> {
  const vida = persona.vida?.trim()
  if (!vida) throw new AIUnavailableError('bad-request')
  const { lectura: _old, ...fresh } = persona
  void _old
  const r = await callAI<{ lectura: string; valores: string[]; nota: string }>({ task: 'visionRead', input: { persona: fresh } }, 30_000)
  return { text: r.lectura, values: r.valores, note: r.nota, for: normalize(vida), createdAt: Date.now() }
}

let readRequest: Promise<VisionRead | null> | null = null

/** La lectura de la visión de ahora: la guardada si vale; si no (o si cambió), la pide y la guarda. */
export function refreshVisionRead(): Promise<VisionRead | null> {
  readRequest ??= (async () => {
    const me = await getMe()
    if (!me?.vision?.trim()) return null
    const saved = await getVisionRead()
    if (readFits(saved, me.vision)) return saved
    const read = await readVision(await personNow(me))
    await saveVisionRead(read)
    return read
  })().finally(() => {
    readRequest = null
  })
  return readRequest
}

// ── Objetivos para la vida que quieres ──────────────────

let ideasRequest: Promise<void> | null = null

/**
 * Si toca (hay visión y cambió algo, o ha pasado una semana), pide a la IA objetivos que le acerquen a la vida que
 * quiere y que aún no tiene. Sin conexión o si falla, no pasa nada: se intenta la próxima vez que se abra.
 */
export function refreshGoalIdeas(force = false): Promise<void> {
  ideasRequest ??= (async () => {
    const me = await getMe()
    const vision = me?.vision?.trim()
    if (!me || !vision) return
    const [objectives, prev] = await Promise.all([db.objectives.toArray(), getGoalIdeas()])
    if (!force && !ideasDue(prev, vision, objectives, Date.now())) return
    const [tasks, completions, perfil] = await Promise.all([db.tasks.toArray(), db.completions.toArray(), insightsContext()])
    const haciendo = habitRates(tasks, completions, dayKey())
    const result = await callAI<{ ideas: { titulo: string; plazo: GoalIdea['horizon']; porque: string }[] }>(
      {
        task: 'goalIdeas',
        input: {
          persona: await personNow(me),
          objetivos: objectives.slice(0, 15).map((o) => ({ titulo: clip(o.title, 100), plazo: `plazo ${HORIZON_LABEL[o.horizon].toLowerCase()}`, conseguido: o.status === 'done' })),
          descartados: (prev?.dismissed ?? []).slice(-15),
          ...(haciendo.length ? { haciendo } : {}),
          ...(perfil ? { perfil } : {}),
        },
      },
      30_000,
    )
    const items = result.ideas.map((i, n) => ({ id: `${Date.now().toString(36)}-${n}`, title: i.titulo, horizon: i.plazo, why: i.porque }))
    await saveGoalIdeas(mergeIdeas(prev, items, ideasKey(vision, objectives), objectives, Date.now()))
  })()
    .catch(() => {})
    .finally(() => {
      ideasRequest = null
    })
  return ideasRequest
}

// ── «Tú» ────────────────────────────────────────────────

/** Noches escritas necesarias para que Mentax diga algo de ti con fundamento. */
export const INSIGHTS_MIN_NIGHTS = 3

/** Actualiza lo que Mentax ve de ti (virtudes, a mejorar, patrones) y lo directa que debe ser. */
export async function refreshInsights(today: DayKey = dayKey()): Promise<Insights> {
  const me = await requireMe()
  const [allNights, logs, tasks, completions, previous] = await Promise.all([db.nights.orderBy('date').reverse().toArray(), db.days.toArray(), db.tasks.toArray(), db.completions.toArray(), insightsContext(false)])
  const calculado = await measuredPatterns(today)
  const written = allNights.filter(readable)
  if (written.length < INSIGHTS_MIN_NIGHTS) throw new AIUnavailableError('bad-request', `Escribe al menos ${INSIGHTS_MIN_NIGHTS} noches para que Mentax pueda conocerte.`)
  const since = addDays(today, -28)
  const recentLogs = logs.filter((l) => l.date >= since && l.date <= today)
  const taskStats = habitRates(tasks, completions, today)
  let best = 0
  for (const l of [...logs].sort((a, b) => (a.date < b.date ? -1 : 1))) best = Math.max(best, streak(logs, l.date))
  const result = await callAI<{ virtudes: Insights['virtudes']; mejorar: Insights['mejorar']; patrones: string[]; directo: number }>({
    task: 'insights',
    input: { persona: await personNow(me), noches: written.slice(0, 20).map((n) => pastOf(n, 350)), porDia: weekdayAverages(recentLogs), tareas: taskStats, rachaMax: best, ...(previous ? { anterior: previous } : {}), ...(calculado.length ? { calculado } : {}) },
  })
  const insights: Insights = { virtudes: result.virtudes, mejorar: result.mejorar, patrones: result.patrones, nights: written.length, updatedAt: Date.now() }
  await saveInsights(insights)
  // Si hace poco Mentax recomendó ayuda, no se endurece el tono aunque la IA lo proponga (auditoría 2026-12, M-3).
  const recentHelp = written.some((n) => n.reply?.ayuda && n.date >= addDays(today, -14))
  await setDirectness(recentHelp ? Math.min(result.directo, me.directness) : result.directo)
  return insights
}

/** Si toca actualizar «Tú» solo: hay noches nuevas desde la última vez y han pasado al menos 3 días. */
export function insightsDue(insights: Insights | null, nightsWritten: number, now: number = Date.now()): boolean {
  if (nightsWritten < INSIGHTS_MIN_NIGHTS) return false
  if (!insights) return true
  return nightsWritten > insights.nights && now - insights.updatedAt > 3 * 86_400_000
}


// ── El plan del día ─────────────────────────────────────

const PLAN_KEY = 'planAI'
const planRequests = new Map<DayKey, Promise<void>>()

/**
 * Afina las propuestas de hoy con la IA: pasos concretos para cada objetivo y tareas de área que encajen con su día
 * (lib/plan/day-facts.ts) y con lo que cuenta. Lo que devuelve se comprueba (lib/plan/plan-check.ts): si algo no pega,
 * se queda la propuesta de siempre. Una vez por día; si no hay conexión, se quedan las de siempre y se vuelve
 * a intentar la próxima vez que se abra la app. Nunca toca una tarea ya hecha.
 */
export function refinePlan(today: DayKey = dayKey()): Promise<void> {
  const pending = planRequests.get(today)
  if (pending) return pending
  const run = (async () => {
    const mark = await db.settings.get(PLAN_KEY)
    if ((mark?.value as { date?: DayKey } | undefined)?.date === today) return
    const me = await getMe()
    if (!me) return
    const [tasks, completions, objectives, nightsAll, perfil] = await Promise.all([db.tasks.toArray(), db.completions.toArray(), db.objectives.toArray(), db.nights.orderBy('date').reverse().limit(6).toArray(), insightsContext()])
    const done = new Set(completions.map((c) => c.id))
    const todays = tasks.filter((t) => t.once === today && (t.origin === 'mentax' || t.origin === 'goal') && !done.has(completionId(t.id, today)))
    if (!todays.length) return
    const [facts, rejected, busyRow, linksRow, studyRow, boxes] = await Promise.all([factsFor(today), getRejections(), db.settings.get(BUSY_KEY), db.settings.get('links'), db.settings.get('study'), db.boxes.toArray()])
    const student = isStudent(me.occupation)
    const tope = facts.heavy || facts.rough || me.dailyMinutes === '10' ? 10 : 30
    const byId = new Map(objectives.map((o) => [o.id, o]))
    const propuestas: PlanProposal[] = todays.slice(0, 8).map((t) => ({
      id: t.id,
      actual: t.title,
      tipo: t.origin === 'goal' ? 'objetivo' : t.templateId === WEEK_TEMPLATE ? 'semana' : 'area',
      para: t.origin === 'goal' ? clip(byId.get(t.objectiveId ?? '')?.title ?? t.title, 90) : t.templateId === WEEK_TEMPLATE ? clip(t.title, 90) : t.area ? AREA_LABEL[t.area] : 'general',
      momento: MOMENT_LABEL[t.moment].toLowerCase(),
      facil: t.level === 'easy',
    }))
    const since = addDays(today, -14)
    const antes = tasks
      .filter((t) => t.once && t.once < today && t.once >= since && (t.origin === 'mentax' || t.origin === 'goal'))
      .sort((a, b) => (a.once! < b.once! ? 1 : -1))
      .slice(0, 30)
      .map((t) => ({ fecha: t.once!, tarea: clip(t.title, 80), hecha: done.has(completionId(t.id, t.once!)) }))
    const rutina = await routineOf(today)
    const persona = await personNow(me)
    const goals = objectives.filter((o) => todays.some((t) => t.objectiveId === o.id)).flatMap((o) => {
      const pressure = goalPressure(o, today)
      return pressure ? [{ id: o.id, title: o.title, text: pressure.text }] : []
    })
    const signals = signalsOf(facts, { slots: busyOn(sanitizeBusy(busyRow?.value), today), goals, student })
    const study = studyForDay(studyRow?.value as StudyState | undefined, today, boxes).map((i) => studyTitle(i, today))
    const linked = linkedTasksOn(linksRow?.value as Links | undefined, today).map((t) => t.title)
    const yaTiene = [...facts.already, ...study, ...linked].map((t) => clip(t, 80)).slice(0, 25)
    const areaRates = me.areas.map((area) => {
      const past = tasks.filter((t) => t.origin === 'mentax' && t.area === area && t.once && t.once < today && t.once >= addDays(today, -30))
      return { area: AREA_LABEL[area], hechas: past.filter((t) => done.has(completionId(t.id, t.once!))).length, de: past.length + rejected.filter((r) => r.area === area && daysBetween(r.date, today) <= 30).length }
    }).filter((a) => a.de >= 3)
    let result: PlanResult
    const ask = () =>
      callAI<PlanResult>(
        {
          task: 'plan',
          input: {
            persona,
            diaSemana: weekdayOf(today),
            objetivos: rutina.objetivos,
            semanaObjetivos: rutina.semanaObjetivos,
            propuestas,
            antes,
            noches: nightsAll.filter((n) => readable(n) && n.date < today).slice(0, 4).map((n) => pastOf(n, 300)),
            ...(perfil ? { perfil } : {}),
            hoy: signals.map(({ id, texto }) => ({ id, texto })),
            yaTiene,
            rechazadas: rejected.filter((r) => r.kind === 'never' || daysBetween(r.date, today) <= 30).slice(-30).map((r) => ({ tarea: clip(r.title, 80), siempre: r.kind === 'never' })),
            ...(areaRates.length ? { porArea: areaRates } : {}),
            tope,
            hora: toClock(nowMinutes()),
          },
        },
        30_000,
      )
    try {
      // Sin reintento aquí: el servidor ya prueba el siguiente proveedor si uno falla (no gastar cuota de más).
      result = await ask()
    } catch (error) {
      // Sin IA configurada no se vuelve a intentar hoy; si falla la conexión, sí, la próxima vez.
      if (error instanceof AIUnavailableError && error.code === 'not-configured') await db.settings.put({ key: PLAN_KEY, value: { date: today } })
      return
    }
    // Lo que no pega no se usa. Las demás propuestas cuentan como ya puestas: así tampoco se repiten entre ellas.
    const titles = new Map(todays.map((t) => [t.id, t.title]))
    const check: Omit<PlanCheck, 'taken'> = { facts, date: today, student, recent: antes, rejected, maxMinutes: tope }
    const good = result.tareas.flatMap(({ id, titulo, motivo }) => {
      const task = todays.find((t) => t.id === id)
      if (!task || planProblem(titulo, { ...check, taken: [...yaTiene, ...[...titles].filter(([other]) => other !== id).map(([, title]) => title)] }, task.origin === 'goal' || task.templateId === WEEK_TEMPLATE)) return []
      titles.set(id, titulo)
      // El motivo que se enseña lo escribe la app, y solo si tiene que ver con esa tarea.
      const why = signals.find((s) => s.id === motivo && (s.goal ? s.goal === task.objectiveId : !!task.area && s.areas.includes(task.area)))
      return [{ id, titulo, ...(why && task.level !== 'easy' ? { nota: why.nota } : {}) }]
    })
    await applyPlanTitles(today, good)
    await db.settings.put({ key: PLAN_KEY, value: { date: today } })
  })().finally(() => planRequests.delete(today))
  planRequests.set(today, run)
  return run
}
