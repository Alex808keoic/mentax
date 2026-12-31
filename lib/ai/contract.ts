/**
 * Contrato entre la app y la ruta /api/ai (nuevo Mentax). Lo comparten cliente y servidor: qué se envía en
 * cada tarea y cómo se limpia lo que devuelve el modelo. La IA es solo gratuita (Cloudflare → Groq → Gateway).
 */
import { helpMessage, type RiskKind } from '../safety'
import type { DayKey, GoalEvidence, GoalVerdict, Mood, Trait } from '../model'
import { MEMORY_KINDS, type MemoryKind, type MemoryUpdate } from '../plan/memory'
import { settleVerdict, verifyEvidence, type GoalCheckDay } from '../plan/goal-check'

/** `no-access`: sin sesión de Google o sin suscripción (D-036 de AXIS); lo decide `withAccess` en el servidor. */
export type AIErrorCode = 'not-configured' | 'rate-limit' | 'bad-request' | 'failed' | 'no-access'
export type AIResponse<T> = { ok: true; data: T } | { ok: false; error: AIErrorCode }

/** Tope del cuerpo de una petición (texto de la noche, historial y contexto ya recortados). */
export const MAX_BODY_BYTES = 60_000

/** Quién es la persona, tal como lo ve la IA. */
export interface PersonContext {
  nombre: string
  edad: number
  /** 1 (muy suave) … 5 (muy directa). */
  directo: number
  /** Lo que quiere mejorar («Salud», «Sueño»…). */
  areas: string[]
  levanta: string
  acuesta: string
  /** Lo que respondió en las preguntas iniciales, en frases (qué le cuesta, qué le motiva, en qué es bueno…). */
  sobre?: string[]
  /** Lo que Mentax recuerda de sus noches (lib/plan/memory.ts). */
  memoria?: string[]
  /** Cómo escribe y habla. */
  estilo?: string
  /** La vida que quiere tener en el futuro, con sus palabras: su brújula. */
  vida?: string
  /** Lo que Mentax vio en esa visión: cómo es, sus valores y cómo acompañarle. */
  lectura?: { texto: string; valores: string[]; nota: string }
}

/** Cómo va su rutina y sus objetivos, en pocas líneas. */
export interface RoutineContext {
  /** Tareas de hoy y si las ha hecho. */
  hoy: { tarea: string; hecha: boolean }[]
  /** % de rutina de los últimos 7 días (de más antiguo a hoy); null si no había plan. */
  semana: (number | null)[]
  racha: number
  objetivos: { titulo: string; plazo: string; avance?: string }[]
  /** Los objetivos de esta semana (los del domingo) y si están hechos. */
  semanaObjetivos: { texto: string; hecho: boolean }[]
  /** Su tiempo de móvil, si lo apunta: límite de ahora, su meta y los últimos días. */
  movil?: { limite: string; meta: string; dias: { dia: DayKey; horas: string; cumplido: boolean }[] }
}

/** Una noche anterior, recortada. */
export interface PastNight {
  fecha: DayKey
  /** Cuándo fue, visto desde el día que se contesta («hace 5 días»). */
  cuando?: string
  texto: string
  animo?: Mood
  /** La frase que le dejó Mentax esa noche (para no repetirse). */
  frase?: string
}

export interface InsightsContext {
  virtudes: string[]
  mejorar: string[]
  patrones: string[]
}

export interface NightInput {
  persona: PersonContext
  rutina: RoutineContext
  diaSemana: string
  /** Lo que escribe esta noche. */
  texto: string
  minutos: 2 | 5 | 0
  /** Las preguntas por las que ha ido escribiendo, en orden («A → B»), si no fue en blanco. */
  guia?: string
  /** Cómo dice que ha ido su día (1–5) y lo que ha sentido, elegido por la persona. */
  animoDicho?: Mood
  sentimientos?: string[]
  /** Lo que ya escribió antes hoy (journaling: varias entradas al día) y lo que le contestaste. */
  antesHoy?: { guia?: string; texto: string; respuesta?: string }[]
  /** La escribe al día siguiente (la de ayer, a destiempo). */
  tarde?: boolean
  /** Solo las noches que hablan de lo mismo que escribe ahora (lib/plan/recall.ts), de cualquier fecha. */
  anteriores: PastNight[]
  /** Las últimas frases que le dejó Mentax, para no repetirlas. */
  frasesAntes?: string[]
  /** Cuándo contó algo serio, si fue hace poco («hace 3 días»): para el tono y la seguridad, no para sacarlo. */
  delicado?: string
  perfil?: InsightsContext
}

export interface NightChatInput {
  persona: PersonContext
  rutina: RoutineContext
  texto: string
  respuesta: { mensaje: string; pregunta: string | null; frase: string }
  conversacion: { quien: 'yo' | 'mentax'; texto: string }[]
  mensaje: string
  /** Noches que hablan de lo mismo (lib/plan/recall.ts). */
  anteriores?: PastNight[]
  delicado?: string
}

/** Las preguntas guía del día para el journaling. */
export interface PromptsInput {
  persona: PersonContext
  diaSemana: string
  rutina: RoutineContext
  anteriores: PastNight[]
  /** Las que ya usó hace poco: no repetirlas ni parecidas. */
  usadas: string[]
  perfil?: InsightsContext
}

export interface PromptsResult {
  preguntas: string[]
}

export interface CookieInput {
  persona: PersonContext
  diaSemana: string
  tareasHoy: string[]
  objetivos: string[]
  /** Cómo fue anoche, si escribió (ánimo y su frase), para no repetir y acompañar. */
  anoche?: { animo?: Mood; resumen: string }
  frasesRecientes: string[]
  /** De qué va la frase de hoy (rota cada día, lib/plan/phrases.ts). */
  tema?: string
}

export interface WeekStatsContext {
  rutina: number | null
  racha: number
  dias: { dia: string; pct: number | null }[]
  objetivosHechos: number
  objetivosTotal: number
  masCumplido?: string
  masCostado?: string
}

export interface WeekInput {
  persona: PersonContext
  semana: string
  loQuePiensa: string
  datos: WeekStatsContext
  noches: PastNight[]
  /** Lo que la app ha medido en sus días (lib/plan/patterns.ts). */
  calculado?: string[]
}

export interface WeekGoalsInput {
  persona: PersonContext
  semana: string
  datos: WeekStatsContext
  comentarioSemana?: string
  texto: string
  /** Lo que ya sabe que tiene la semana que viene: exámenes, entregas, entrenos. */
  agenda?: string[]
  /** Cómo le ha ido con los objetivos de otras semanas. */
  historial?: { hechos: number; de: number; sinHacer: string[] }
}

export interface InsightsInput {
  persona: PersonContext
  noches: PastNight[]
  /** Media de rutina por día de la semana (lunes…domingo). */
  porDia: (number | null)[]
  tareas: { tarea: string; hechas: number; de: number }[]
  rachaMax: number
  anterior?: InsightsContext
  /** Lo que la app ha medido en sus días (lib/plan/patterns.ts). */
  calculado?: string[]
}

/** Una propuesta de hoy que Mentax puede afinar. */
export interface PlanProposal {
  id: string
  /** Lo que propone ahora (la plantilla). */
  actual: string
  tipo: 'objetivo' | 'area' | 'semana'
  /** El objetivo (si es para un objetivo) o el área que trabaja. */
  para: string
  momento: string
  /** Estos días ha costado: toca una versión más fácil. */
  facil: boolean
}

export interface PlanInput {
  persona: PersonContext
  diaSemana: string
  objetivos: RoutineContext['objetivos']
  semanaObjetivos: RoutineContext['semanaObjetivos']
  propuestas: PlanProposal[]
  /** Lo que Mentax propuso los últimos días y si lo hizo (para no repetirse y ajustar la dificultad). */
  antes: { fecha: DayKey; tarea: string; hecha: boolean }[]
  noches: PastNight[]
  perfil?: InsightsContext
  /** Los hechos de hoy (lib/plan/day-facts.ts): cada tarea puede decir en cuál se basa. */
  hoy?: { id: string; texto: string }[]
  /** Lo que ya tiene hoy: no repetirlo. */
  yaTiene?: string[]
  /** Lo que ha quitado: `siempre`, no lo quiere nunca. */
  rechazadas?: { tarea: string; siempre: boolean }[]
  /** Qué parte hace de lo que se le propone de cada área. */
  porArea?: { area: string; hechas: number; de: number }[]
  /** Minutos como mucho por tarea. */
  tope?: number
  /** «17:05» */
  hora?: string
}

export type AIRequestBody =
  | { task: 'night'; input: NightInput }
  | { task: 'nightChat'; input: NightChatInput }
  | { task: 'cookie'; input: CookieInput }
  | { task: 'week'; input: WeekInput }
  | { task: 'weekGoals'; input: WeekGoalsInput }
  | { task: 'insights'; input: InsightsInput }
  | { task: 'plan'; input: PlanInput }
  | { task: 'memory'; input: MemoryInput }
  | { task: 'goalIdeas'; input: GoalIdeasInput }
  | { task: 'visionRead'; input: { persona: PersonContext } }
  | { task: 'goalCheck'; input: GoalCheckInput }
  | { task: 'prompts'; input: PromptsInput }

export const AI_TASKS = ['night', 'nightChat', 'cookie', 'week', 'weekGoals', 'insights', 'plan', 'memory', 'goalIdeas', 'visionRead', 'goalCheck', 'prompts'] as const

/** «¿Lo he cumplido?»: un objetivo de la semana y lo que hay de cada día hasta hoy. */
export interface GoalCheckInput {
  persona: PersonContext
  objetivo: string
  /** Lo marcó como hecho él mismo (no es una prueba: solo se menciona). */
  marcado: boolean
  hoy: DayKey
  /** Días que quedan de semana después de hoy (0 = es domingo, la semana se acaba). */
  quedan: number
  dias: GoalCheckDay[]
}

export interface GoalCheckResult {
  veredicto: GoalVerdict
  explicacion: string
  pruebas: GoalEvidence[]
}

export interface VisionReadResult {
  lectura: string
  valores: string[]
  nota: string
}

/** Objetivos que le acercarían a la vida que quiere y que todavía no tiene. */
export interface GoalIdeasInput {
  persona: PersonContext
  /** Sus objetivos (activos y conseguidos), para no repetirlos. */
  objetivos: { titulo: string; plazo: string; conseguido: boolean }[]
  /** Ideas que ya descartó: no volver a proponerlas. */
  descartados: string[]
  /** Lo que ya hace en su rutina y cuánto lo cumple. */
  haciendo?: { tarea: string; hechas: number; de: number }[]
  perfil?: InsightsContext
}

export interface GoalIdeasResult {
  ideas: { titulo: string; plazo: 'short' | 'medium' | 'long'; porque: string }[]
}

/** Después de una noche: actualizar lo que Mentax recuerda de la persona. */
export interface MemoryInput {
  persona: PersonContext
  fecha: DayKey
  /** Lo que ya recuerda, con su id para poder cambiarlo o quitarlo. */
  actual: { id: string; tipo: string; texto: string }[]
  estiloActual?: string
  /** Lo que ha escrito esta noche (y lo que ha hablado después con Mentax). */
  texto: string
  chat: string[]
}

// ── Salidas ya limpias ──────────────────────────────────

export interface NightResult {
  mensaje: string
  pregunta: string | null
  frase: string
  animo: Mood | null
  ayuda: string | null
  /** Ajuste de lo directa que es Mentax: -1 más suave, 0 igual, +1 más directa. */
  ajuste: -1 | 0 | 1
}

export interface ChatResult {
  mensaje: string
  ayuda: string | null
}

export interface CookieResult {
  frase: string
}

export interface WeekResult {
  comentario: string
  /** Vacía si hay que recomendar ayuda: en un momento así no toca una frase motivadora. */
  frase: string
  ayuda: string | null
}

export interface WeekGoalsResult {
  comentario: string
  objetivos: string[]
  ayuda: string | null
}

export interface InsightsResult {
  virtudes: Trait[]
  mejorar: Trait[]
  patrones: string[]
  directo: number
}

export interface PlanResult {
  /** `motivo`: el id del hecho de hoy en que se basa, si se basa en alguno. */
  tareas: { id: string; titulo: string; motivo?: string }[]
}

// ── Validación de la petición ───────────────────────────

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Comprueba la forma mínima de la petición; el contenido ya viene recortado por el cliente. */
export function parseAIRequest(raw: unknown): AIRequestBody | null {
  if (!isObject(raw) || typeof raw.task !== 'string' || !isObject(raw.input)) return null
  if (!(AI_TASKS as readonly string[]).includes(raw.task)) return null
  const input = raw.input
  if (!isObject(input.persona) || typeof (input.persona as Record<string, unknown>).nombre !== 'string') return null
  if ((raw.task === 'night' || raw.task === 'nightChat') && typeof input.texto !== 'string') return null
  if (raw.task === 'nightChat' && typeof input.mensaje !== 'string') return null
  if (raw.task === 'week' && typeof input.loQuePiensa !== 'string') return null
  if (raw.task === 'weekGoals' && typeof input.texto !== 'string') return null
  if (raw.task === 'memory' && (typeof input.texto !== 'string' || !Array.isArray(input.actual) || !Array.isArray(input.chat))) return null
  if (raw.task === 'goalIdeas' && (!Array.isArray(input.objetivos) || !Array.isArray(input.descartados) || typeof (input.persona as Record<string, unknown>).vida !== 'string')) return null
  if (raw.task === 'visionRead' && typeof (input.persona as Record<string, unknown>).vida !== 'string') return null
  if (raw.task === 'goalCheck' && (typeof input.objetivo !== 'string' || !input.objetivo.trim() || !Array.isArray(input.dias) || input.dias.length === 0 || input.dias.length > 7)) return null
  if (raw.task === 'prompts' && (!Array.isArray(input.anteriores) || !Array.isArray(input.usadas))) return null
  if (raw.task === 'plan' && (!Array.isArray(input.propuestas) || input.propuestas.length === 0 || input.propuestas.length > 8)) return null
  return raw as unknown as AIRequestBody
}

// ── Limpieza de lo que devuelve el modelo ───────────────

/**
 * Mentax no sabe el género de la persona y el modelo tiende a suponerlo («no estás sola»), aunque el prompt lo
 * prohíba (prueba real 2026-12-12). Las frases de siempre se pasan a forma neutra. Solo tras estos verbos, para
 * no tocar «solo» como adverbio («solo quiero dormir»).
 */
export function neutral(t: string): string {
  return t
    .replace(/\b(est[aá]s|estar|estes|estés|quedes|quedarte|te quedas|sentirte|te sientes|te sientas|sientes|pasar esto|pasarlo|vivirlo|cargar con esto|enfrentarlo|afrontarlo)\s+(?:tú\s+)?sol[oa](?:\/[oa])?\b/gi, '$1 a solas')
    .replace(/\b(sentirte|te sientes|te sientas|estar|estás|est[eé]s)\s+acompañad[oa](?:\/[oa])?\b/gi, '$1 en compañía')
    .replace(/\b(solo|sola)\/a\b/gi, 'a solas')
    .replace(/\b(con (?:esto|este|todo)|llevar|cargar|pasar)\b([^.,;:?!]{0,40}?) tú sol[oa]\b/gi, '$1$2 a solas')
    // «Cargar con este peso tú solo.», pero no «tú solo tienes que…».
    .replace(/\btú sol[oa](?=[.,;:!?)]|$)/gi, 'a solas')
}

/** Texto limpio de como mucho `max` caracteres; si hay que cortar, por el final de una frase, no a media palabra. */
export const text = (v: unknown, max: number): string => {
  if (typeof v !== 'string') return ''
  const t = neutral(v.replace(/\s+\n/g, '\n').trim())
  if (t.length <= max) return t
  const cut = t.slice(0, max)
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '), cut.lastIndexOf('.\n'))
  if (end >= max * 0.6) return cut.slice(0, end + 1)
  const space = cut.lastIndexOf(' ')
  return `${cut.slice(0, space > max * 0.6 ? space : max - 1).trimEnd()}…`
}
const optional = (v: unknown, max: number): string | null => {
  const t = text(v, max)
  return t ? t : null
}
const mood = (v: unknown): Mood | null => {
  const n = typeof v === 'number' ? Math.round(v) : Number.NaN
  return n >= 1 && n <= 5 ? (n as Mood) : null
}
const unquote = (s: string) => s.replace(/^[«"“']+|[»"”']+$/g, '').trim()

/** Si la IA solo trae la ayuda, se contesta con esto: la ayuda no se pierde nunca por un formato incompleto. */
export const HELP_ONLY_MESSAGE = 'Gracias por contármelo. Lo que cuentas me importa, y ahora lo primero es que no estés a solas con esto.'

/**
 * El texto de la tarjeta de ayuda. Con señales de la red local, el fijo. El de la IA solo si es ella quien las vio y no
 * habla de teléfonos: en la prueba real llamó al 024 «línea de ayuda para menores». Los números van en los botones.
 */
export function helpText(kinds: readonly RiskKind[], message?: string | null): string {
  return kinds.length === 0 && message && !/\d{3}/.test(message) ? message : helpMessage(kinds)
}

/** Una respuesta rota («Ese», visto con la IA real) no se enseña: contesta el siguiente proveedor. */
const broken = (t: string, words: number): boolean => t.split(/\s+/).filter(Boolean).length < words && !/[.!?…)»"]$/.test(t)

export function cleanNight(raw: unknown): NightResult | null {
  if (!isObject(raw)) return null
  const ayuda = optional(raw.ayudaProfesional, 500)
  const mensaje = text(raw.mensaje, 1600) || (ayuda ? HELP_ONLY_MESSAGE : '')
  // En crisis no hay frase motivadora (puede sonar a positividad forzada); si no, es obligatoria.
  const frase = ayuda ? '' : unquote(text(raw.frase, 200))
  // Sin frase vale si pregunta algo: con dos palabras escritas, la IA hace bien en no soltar una (prueba real).
  const pregunta = optional(raw.pregunta, 240)
  if (!mensaje || (!ayuda && !frase && !pregunta)) return null
  if (broken(mensaje, 6)) return null
  // Si hay que recomendar ayuda, nunca se endurece el tono.
  const ajuste = ayuda ? -1 : raw.ajuste === 1 || raw.ajuste === -1 ? raw.ajuste : 0
  return { mensaje, pregunta, frase, animo: mood(raw.animo), ayuda, ajuste }
}

/** Las preguntas guía: 2 o 3, cortas, que sean preguntas y sin repetirse. */
export function cleanPrompts(raw: unknown): PromptsResult | null {
  if (!isObject(raw) || !Array.isArray(raw.preguntas)) return null
  const seen = new Set<string>()
  const preguntas: string[] = []
  for (const p of raw.preguntas) {
    let q = unquote(text(p, 160)).replace(/^\s*(?:\d+[.)]|[-•])\s*/, '')
    if (!q) continue
    if (!q.includes('?')) continue
    if (!q.startsWith('¿') && /^[A-ZÁÉÍÓÚÑa-záéíóúñ]/.test(q) && q.indexOf('?') === q.length - 1 && !q.includes('¿')) q = `¿${q}`
    const key = q.toLowerCase()
    if (q.length < 12 || q.length > 150 || seen.has(key)) continue
    seen.add(key)
    preguntas.push(q.charAt(0) === '¿' ? q : q.charAt(0).toUpperCase() + q.slice(1))
  }
  return preguntas.length >= 2 ? { preguntas: preguntas.slice(0, 3) } : null
}

export function cleanMemory(raw: unknown, ids: readonly string[]): MemoryUpdate | null {
  if (!isObject(raw)) return null
  const list = (v: unknown) => (Array.isArray(v) ? v : [])
  const known = new Set(ids)
  const nuevos = list(raw.nuevos)
    .filter(isObject)
    .map((n) => ({ tipo: n.tipo as MemoryKind, texto: text(n.texto, 140) }))
    .filter((n) => n.texto && (MEMORY_KINDS as readonly string[]).includes(n.tipo))
    .slice(0, 6)
  const cambiar = list(raw.cambiar)
    .filter(isObject)
    .map((c) => ({ id: String(c.id ?? ''), texto: text(c.texto, 140) }))
    .filter((c) => known.has(c.id) && c.texto)
    .slice(0, 6)
  const quitar = list(raw.quitar).map(String).filter((id) => known.has(id)).slice(0, 6)
  return { nuevos, cambiar, quitar, estilo: optional(raw.estilo, 200) }
}

export function cleanChat(raw: unknown): ChatResult | null {
  if (!isObject(raw)) return null
  const ayuda = optional(raw.ayudaProfesional, 500)
  const mensaje = text(raw.mensaje, 1200) || (ayuda ? HELP_ONLY_MESSAGE : '')
  return mensaje && !broken(mensaje, 3) ? { mensaje, ayuda } : null
}

export function cleanCookie(raw: unknown): CookieResult | null {
  if (!isObject(raw)) return null
  const frase = unquote(text(raw.frase, 160))
  // Corta y sencilla: si se alarga, mejor la frase de reserva.
  const words = frase.split(/\s+/).filter(Boolean).length
  // El prompt pide 12 palabras; se admite un poco de margen, no el doble.
  return frase.length >= 8 && words <= 14 ? { frase } : null
}

export function cleanWeek(raw: unknown): WeekResult | null {
  if (!isObject(raw)) return null
  const ayuda = optional(raw.ayudaProfesional, 500)
  const comentario = text(raw.comentario, 1600) || (ayuda ? HELP_ONLY_MESSAGE : '')
  const frase = ayuda ? '' : unquote(text(raw.frase, 200))
  return comentario && (ayuda || frase) ? { comentario, frase, ayuda } : null
}

export function cleanGoalIdeas(raw: unknown): GoalIdeasResult | null {
  if (!isObject(raw) || !Array.isArray(raw.ideas)) return null
  const ideas = raw.ideas
    .filter(isObject)
    .map((i) => ({ titulo: unquote(text(i.titulo, 80).replace(/[.;]+$/, '')).replace(/[.;]+$/, ''), plazo: i.plazo, porque: text(i.porque, 200) }))
    .filter((i): i is GoalIdeasResult['ideas'][number] => i.titulo.length >= 3 && !!i.porque && (i.plazo === 'short' || i.plazo === 'medium' || i.plazo === 'long'))
    .slice(0, 3)
  return { ideas }
}

export function cleanVisionRead(raw: unknown): VisionReadResult | null {
  if (!isObject(raw)) return null
  const lectura = text(raw.lectura, 900)
  const valores = Array.isArray(raw.valores) ? raw.valores.map((v) => unquote(text(v, 24)).replace(/[.;]+$/, '')).filter((v) => v.length >= 3).map((v) => v.charAt(0).toUpperCase() + v.slice(1)).slice(0, 4) : []
  const nota = text(raw.nota, 240)
  return lectura.length >= 40 ? { lectura, valores, nota } : null
}

export function cleanWeekGoals(raw: unknown): WeekGoalsResult | null {
  if (!isObject(raw)) return null
  const objetivos = (Array.isArray(raw.objetivos) ? raw.objetivos : []).map((o) => unquote(text(o, 90)).replace(/\.$/, '')).filter((o) => o.length >= 3).slice(0, 6)
  const ayuda = optional(raw.ayudaProfesional, 500)
  const comentario = text(raw.comentario, 700) || (ayuda ? HELP_ONLY_MESSAGE : '')
  if (ayuda) return { comentario, objetivos, ayuda }
  return objetivos.length && comentario ? { comentario, objetivos, ayuda } : null
}

/**
 * La respuesta de «¿lo he cumplido?»: las pruebas se comprueban contra los datos que se enviaron y, si no se
 * sostiene ninguna, Mentax dice que no lo sabe (nunca un veredicto sin pruebas).
 */
export function cleanGoalCheck(raw: unknown, input: Pick<GoalCheckInput, 'dias'>): GoalCheckResult | null {
  if (!isObject(raw)) return null
  const explicacion = text(raw.explicacion, 1400)
  if (!explicacion && raw.veredicto !== 'sinDatos') return null
  return settleVerdict(raw.veredicto, explicacion, verifyEvidence(raw.pruebas, input.dias))
}

const traits = (v: unknown): Trait[] =>
  Array.isArray(v)
    ? v
        .filter(isObject)
        .map((t) => ({ titulo: text(t.titulo, 60).replace(/\.$/, ''), texto: text(t.texto, 240) }))
        .filter((t) => t.titulo && t.texto)
        .slice(0, 3)
    : []

export function cleanInsights(raw: unknown): InsightsResult | null {
  if (!isObject(raw)) return null
  const virtudes = traits(raw.virtudes)
  const mejorar = traits(raw.mejorar)
  const patrones = Array.isArray(raw.patrones) ? raw.patrones.map((p) => text(p, 220)).filter(Boolean).slice(0, 4) : []
  if (!virtudes.length && !mejorar.length) return null
  const d = typeof raw.directo === 'number' ? Math.round(raw.directo) : 4
  return { virtudes, mejorar, patrones, directo: Math.min(5, Math.max(1, d)) }
}

/** Las tareas afinadas: solo las de las propuestas pedidas, cortas, sin punto final ni repetidas. */
export function cleanPlan(raw: unknown, ids: readonly string[]): PlanResult | null {
  if (!isObject(raw) || !Array.isArray(raw.tareas)) return null
  const known = new Set(ids)
  const seen = new Set<string>()
  const tareas: PlanResult['tareas'] = []
  for (const t of raw.tareas) {
    if (!isObject(t) || typeof t.id !== 'string' || !known.has(t.id) || seen.has(t.id)) continue
    const titulo = unquote(text(t.titulo, 80)).replace(/[.;]+$/, '')
    if (titulo.length < 4 || titulo.length > 75) continue
    seen.add(t.id)
    const motivo = typeof t.motivo === 'string' && /^h\d+$/.test(t.motivo.trim()) ? t.motivo.trim() : ''
    tareas.push({ id: t.id, titulo: titulo.charAt(0).toUpperCase() + titulo.slice(1), ...(motivo ? { motivo } : {}) })
  }
  return tareas.length ? { tareas } : null
}
