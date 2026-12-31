/**
 * Journaling: la página de cada día. Funciones puras.
 *
 * - Cómo ha ido el día lo dice la persona (`mood` y `feelings`), no lo adivina la IA.
 * - La página guía: empieza por «¿Qué te ha pasado hoy?» y sigue con lo que sintió y con lo que se lleva. Las dos
 *   últimas cambian según cómo está. Por qué así, en el README («Cómo guía la página»).
 * - Puede tener varias entradas al día, y cada una se comparte con Mentax o es solo para ti.
 * - `dayText` y `dayChat` son para la IA: nunca llevan lo que es solo para ti. Para enseñar la página, `pageText`.
 */
import type { AreaId, ChatLine, DayKey, Mood, Night } from '../model'
import { addDays } from '../dates'
import { detectRisk } from '../safety'

// ── Cómo ha ido el día ──────────────────────────────────

/** El ánimo de un día: el que dice la persona; si no lo dijo, el que leyó Mentax. */
export function dayMood(n: { mood?: Mood; reply?: { animo: Mood | null } }): Mood | null {
  return n.mood ?? n.reply?.animo ?? null
}

/** Palabras para lo que se siente: sustantivos, que no marcan el género. */
export const FEELINGS = [
  'calma', 'alegría', 'orgullo', 'ilusión', 'gratitud', 'alivio',
  'cansancio', 'aburrimiento', 'agobio', 'nervios', 'miedo',
  'enfado', 'envidia', 'tristeza', 'soledad', 'decepción', 'vergüenza', 'culpa',
] as const
export type Feeling = (typeof FEELINGS)[number]
export const MAX_FEELINGS = 3

const HARD: readonly Feeling[] = ['agobio', 'tristeza', 'enfado', 'nervios', 'cansancio', 'soledad', 'decepción', 'vergüenza', 'culpa', 'miedo', 'envidia']
const PLAIN: readonly Feeling[] = ['calma', 'cansancio', 'aburrimiento', 'nervios', 'agobio', 'ilusión', 'enfado', 'tristeza', 'alivio']
const GOOD: readonly Feeling[] = ['alegría', 'calma', 'orgullo', 'ilusión', 'gratitud', 'alivio', 'cansancio', 'nervios']

/** Las palabras que se ofrecen según el día, y las que ya había elegido aunque ahora no tocaran. */
export function feelingsFor(mood: Mood, chosen: readonly string[] = []): string[] {
  const list: readonly string[] = mood <= 2 ? HARD : mood === 3 ? PLAIN : GOOD
  return [...list, ...chosen.filter((f) => !list.includes(f))]
}

// ── La página guía ──────────────────────────────────────

/** Con la que empieza la página de siempre. */
export const DAY_PROMPT = '¿Qué te ha pasado hoy?'
export const LATE_DAY_PROMPT = '¿Qué te pasó ayer?'

type Follow = { feel: readonly string[]; keep: readonly string[] }

/** Cómo seguir: primero lo que sintió, después lo que se lleva. Con lo malo, tomando distancia para no darle vueltas. */
const FOLLOW: Record<'overwhelm' | 'anger' | 'sad' | 'shame' | 'tired' | 'hard' | 'plain' | 'good', Follow> = {
  overwhelm: {
    feel: ['¿Qué es lo que más te pesa de todo eso?', '¿Qué temes que pase, y qué es lo más probable que pase?'],
    keep: ['¿Qué parte depende de ti, y cuál es el primer paso?', '¿Qué puede esperar a mañana sin que pase nada?'],
  },
  anger: {
    feel: ['¿Qué fue exactamente lo que te molestó?', '¿Qué era importante para ti ahí?'],
    keep: ['¿Cómo lo contaría alguien que lo vio desde fuera?', '¿Qué quieres hacer con esto cuando se te pase el enfado?'],
  },
  sad: {
    feel: ['¿Qué te ha faltado hoy?', '¿En qué momento lo has notado más?'],
    keep: ['Si alguien a quien quieres se sintiera así, ¿qué le dirías?', '¿A quién se lo podrías contar?'],
  },
  shame: {
    feel: ['¿Qué crees que pensaron los demás, y qué sabes de verdad?', '¿Qué es lo que más te incomoda de lo que pasó?'],
    keep: ['Si le hubiera pasado a alguien a quien quieres, ¿qué le dirías?', '¿Cómo lo verás dentro de un mes?'],
  },
  tired: {
    feel: ['¿Qué te ha quitado más energía?', '¿Qué te ha dado un respiro, aunque fuera pequeño?'],
    keep: ['¿Qué te vendría bien mañana para llegar mejor?', '¿Qué podrías quitarte de encima?'],
  },
  hard: {
    feel: ['¿Qué ha sido lo más difícil, y qué sentiste?', '¿En qué momento se torció, y qué sentiste?'],
    keep: ['Si le hubiera pasado a alguien a quien quieres, ¿qué le dirías?', '¿Qué te ayudaría un poco ahora mismo?'],
  },
  plain: {
    feel: ['¿Qué momento te ha importado más, y qué sentiste?', '¿Qué te ha rondado la cabeza hoy?', '¿Con quién has estado a gusto, o a disgusto?'],
    keep: ['¿Qué te llevas de hoy?', '¿Qué repetirías y qué cambiarías?', '¿Qué cosa pequeña ha estado bien?'],
  },
  good: {
    feel: ['¿Cuál ha sido el mejor momento? Cuéntalo con detalle.', '¿Qué o quién ha hecho que fuera un buen día?'],
    keep: ['¿Qué hiciste tú para que saliera bien?', '¿Cómo podrías repetirlo?'],
  },
}

const KIND_OF: Partial<Record<string, keyof typeof FOLLOW>> = {
  agobio: 'overwhelm', nervios: 'overwhelm', miedo: 'overwhelm',
  enfado: 'anger', envidia: 'anger',
  tristeza: 'sad', soledad: 'sad', 'decepción': 'sad',
  'vergüenza': 'shame', culpa: 'shame',
  cansancio: 'tired', aburrimiento: 'tired',
}

const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)
const dayNumber = (date: DayKey) => Math.floor(Date.parse(`${date}T12:00:00Z`) / 86_400_000)
const turn = <T>(list: readonly T[], n: number): T => list[n % list.length]

/** Las dos preguntas que siguen a «¿Qué te ha pasado hoy?», según cómo está. Cambian de un día a otro. */
export function followUps(date: DayKey, mood: Mood | null, feelings: readonly string[] = []): [string, string] {
  // En un día bueno, el cansancio o los nervios no lo convierten en malo.
  const kind = mood !== null && mood >= 4 ? 'good' : feelings.map((f) => KIND_OF[f]).find(Boolean) ?? (mood !== null && mood <= 2 ? 'hard' : 'plain')
  const { feel, keep } = FOLLOW[kind]
  const n = dayNumber(date)
  return [turn(feel, n), turn(keep, n)]
}

export type PathId = 'day' | 'empty' | 'hurt' | 'good' | 'decide' | 'you' | 'free'

export interface WritingPath {
  id: PathId
  label: string
  sub: string
  /** Las preguntas, en orden. La primera abre la página; las demás se ofrecen según se escribe. */
  steps: string[]
}

/** Otras maneras de escribir, para cuando contar el día no es lo que hace falta. */
export const OTHER_PATHS: readonly WritingPath[] = [
  { id: 'empty', label: 'Vaciar la cabeza', sub: 'Cuando tienes mil cosas a la vez', steps: ['Suelta todo lo que tienes en la cabeza, sin orden.', 'De todo eso, ¿qué depende de ti?', '¿Cuál es el primer paso, y cuándo lo das?'] },
  { id: 'hurt', label: 'Algo que me ha dolido', sub: 'Para verlo con un poco de distancia', steps: ['¿Qué ha pasado? Cuéntalo como si lo hubieras visto desde fuera.', '¿Qué sentiste, y qué era importante para ti ahí?', 'Si le hubiera pasado a alguien a quien quieres, ¿qué le dirías?'] },
  { id: 'good', label: 'Algo bueno', sub: 'Para que no se te escape', steps: ['¿Qué ha estado bien? Cuéntalo con detalle.', '¿Qué hiciste tú, o quién ayudó, para que pasara?', '¿Cómo puedes tener más de eso?'] },
  { id: 'decide', label: 'Una decisión', sub: 'Para aclararte', steps: ['¿Qué tienes que decidir?', '¿Qué ganas y qué pierdes con cada opción?', '¿Qué elegirías si nadie fuera a opinar?'] },
]

/** La página de siempre: contar el día. */
export function dayPath(date: DayKey, mood: Mood | null, feelings: readonly string[] = [], late = false): WritingPath {
  return { id: 'day', label: late ? 'Contar el día de ayer' : 'Contar el día', sub: 'Lo que ha pasado y cómo te ha dejado', steps: [late ? LATE_DAY_PROMPT : DAY_PROMPT, ...followUps(date, mood, feelings)] }
}

/** Una pregunta pensada para la persona (de la IA o del banco local). */
export function youPath(question: string): WritingPath {
  return { id: 'you', label: 'Una pregunta para ti', sub: 'Según lo que has ido contando', steps: [question, '¿Qué te llevas de esto?'] }
}

/** El camino de una entrada ya escrita, por la pregunta con la que empezó: null = contar el día; `free` = en blanco. */
export function pathOf(prompt: string | null | undefined): WritingPath | 'free' | null {
  if (!prompt) return 'free'
  if (prompt === DAY_PROMPT || prompt === LATE_DAY_PROMPT) return null
  return OTHER_PATHS.find((p) => p.steps[0] === prompt) ?? youPath(prompt)
}

/** Con «2 minutos» en las preguntas iniciales, la página va al grano: la primera pregunta y la última. */
export function stepsFor(path: WritingPath, short: boolean): string[] {
  return short && path.steps.length > 2 ? [path.steps[0], path.steps[path.steps.length - 1]] : path.steps
}

/** La pregunta que toca después de las que ya ha abierto, o null si no quedan. */
export function nextQuestion(steps: readonly string[], asked: readonly string[]): string | null {
  return asked.length > 0 && asked.length < steps.length ? steps[asked.length] : null
}

const FIXED = new Set([DAY_PROMPT, LATE_DAY_PROMPT, ...OTHER_PATHS.map((p) => p.steps[0])])
/** Si la pregunta es de las pensadas para la persona, y no una de las que abren siempre la página. */
export const isOwnQuestion = (prompt: string | null | undefined): prompt is string => !!prompt && !FIXED.has(prompt)

// ── Lo que hay escrito ──────────────────────────────────

export interface PageEntry {
  prompt: string | null
  text: string
  chat: ChatLine[]
  private: boolean
}

/** Todas las entradas del día con su texto, de la más antigua a la actual, también las que son solo para ti. */
export function dayEntries(n: Night): PageEntry[] {
  const earlier = (n.entries ?? []).map((e) => ({ prompt: e.prompt, text: e.text, chat: e.chat, private: !!e.private }))
  return [...earlier, { prompt: n.prompt ?? null, text: n.text, chat: n.chat, private: !!n.private }].filter((e) => e.text.trim())
}

/** Las entradas que puede leer la IA. */
export const sharedEntries = (n: Night): PageEntry[] => dayEntries(n).filter((e) => !e.private)

/** Lo que la IA puede leer de ese día, entrada a entrada; con la pregunta delante si partió de una. */
export function dayText(n: Night): string {
  return sharedEntries(n)
    .map((e) => (e.prompt ? `(${e.prompt}) ${e.text.trim()}` : e.text.trim()))
    .join('\n\n')
}

/** Lo que habló con Mentax ese día, en las entradas que puede leer. */
export function dayChat(n: Night): ChatLine[] {
  return sharedEntries(n).flatMap((e) => e.chat)
}

/** La página tal como la escribió, para enseñársela a ella: todo, sin las preguntas. */
export const pageText = (n: Night): string => dayEntries(n).map((e) => e.text.trim()).join('\n\n')

const countWords = (t: string) => t.trim().split(/\s+/).filter(Boolean).length

/** Cuánto debe extenderse Mentax, según lo que ha escrito la persona (2 = corto, 5 = medio, 0 = sin prisa). */
export function replyLength(text: string): 2 | 5 | 0 {
  const n = countWords(text)
  return n < 35 ? 2 : n < 160 ? 5 : 0
}

// ── Volver a leer ───────────────────────────────────────

const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

/** Busca en lo escrito (sin tildes ni mayúsculas): todas las palabras tienen que estar en el mismo día. */
export function searchNights(nights: readonly Night[], query: string): Night[] {
  const wanted = plain(query).split(/\s+/).filter(Boolean)
  if (!wanted.length) return [...nights]
  return nights.filter((n) => {
    const page = plain(`${pageText(n)} ${(n.feelings ?? []).join(' ')}`)
    return wanted.every((w) => page.includes(w))
  })
}

const LOOK_BACK: readonly { days: number; label: string }[] = [
  { days: 365, label: 'Hace un año' },
  { days: 182, label: 'Hace seis meses' },
  { days: 91, label: 'Hace tres meses' },
  { days: 30, label: 'Hace un mes' },
]

/**
 * Una página de otra época para volver a leerla. Nunca un día malo ni uno con señales de riesgo: eso solo sale si la
 * persona lo busca.
 */
export function lookBack(nights: readonly Night[], date: DayKey): { label: string; night: Night } | null {
  const byDate = new Map(nights.map((n) => [n.date, n]))
  for (const { days, label } of LOOK_BACK) {
    const night = byDate.get(addDays(date, -days))
    if (!night || countWords(pageText(night)) < 12) continue
    const helped = night.reply?.ayuda || night.entries?.some((e) => e.reply?.ayuda)
    if ((dayMood(night) ?? 3) < 3 || helped || detectRisk(pageText(night))) continue
    return { label, night }
  }
  return null
}

// ── Una pregunta para ti ────────────────────────────────

/** Las preguntas propias que ya usó (las más recientes primero), para no repetirlas. */
export function usedPrompts(nights: readonly Night[]): string[] {
  return [...nights]
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .flatMap((n) => [n.prompt ?? null, ...(n.entries ?? []).map((e) => e.prompt)])
    .filter(isOwnQuestion)
}

/** Preguntas de reserva, por si no hay IA. Concretas: se contestan con algo que ha pasado, no con una teoría sobre uno. */
export const GENERAL_PROMPTS: readonly string[] = [
  '¿Qué te ha rondado la cabeza hoy, aunque no se lo hayas dicho a nadie?',
  '¿Qué has hecho esta semana que te enorgullezca, aunque sea pequeño?',
  '¿Qué te ha quitado energía estos días y qué te la ha dado?',
  '¿Qué estás dejando para luego, y qué te frena?',
  '¿Con quién has estado a gusto esta semana, y por qué?',
  '¿Qué te preocupa ahora mismo? ¿Qué parte depende de ti?',
  '¿Qué has aprendido esta semana de algo que salió mal?',
  '¿Qué momento de hoy te gustaría recordar dentro de un año?',
  '¿Qué opinión de otra persona te ha pesado más de la cuenta?',
  '¿Cuándo fue la última vez que se te pasó el tiempo volando? ¿Qué hacías?',
  '¿Qué se te da mejor que hace un año?',
  '¿A quién admiras de la gente que conoces, y por qué?',
  '¿Qué harías mañana si no te diera corte?',
  '¿Qué te gustaría haberle dicho a alguien y no le has dicho?',
  '¿Qué te hace falta ahora mismo que no estás pidiendo?',
  '¿Qué te ha hecho reír últimamente?',
  '¿Qué costumbre tuya te está ayudando, y cuál te está costando?',
  '¿Qué te ha sorprendido de ti esta semana?',
  '¿A quién le darías las gracias hoy, y por qué en concreto?',
  '¿Qué te gustaría que fuera distinto dentro de un mes?',
]

const AREA_PROMPTS: Partial<Record<AreaId, readonly string[]>> = {
  health: ['¿Qué has hecho hoy por tu salud, y qué te ha costado?', '¿Cómo ha estado tu cuerpo hoy, y a qué crees que se debe?'],
  sport: ['¿Cómo llegaste al último entreno y cómo saliste?', '¿Qué haces cuando un entreno o un partido se pone cuesta arriba?'],
  sleep: ['¿Qué te está quitando el sueño últimamente?', '¿En qué notas los días que duermes bien?'],
  study: ['¿Qué te ha distraído hoy, y qué te habría ayudado?', '¿Qué asignatura o tarea se te atraganta, y qué parte exactamente?'],
  home: ['¿Qué rincón de tu casa te gustaría tener de otra manera, y por qué?'],
  people: ['¿Con quién has estado a gusto hoy, y qué tenía ese rato?', '¿Hay alguien con quien tengas algo pendiente de hablar?'],
  money: ['¿Qué has comprado o querido comprar estos días, y qué buscabas?'],
  mind: ['¿Qué pensamiento se te ha repetido hoy?', '¿Qué cosa buena de hoy casi se te escapa?'],
  habits: ['¿En qué momento te ha tentado hoy ese hábito, y qué estabas haciendo justo antes?'],
}

/**
 * Tres preguntas de reserva para el día: una de sus áreas (si hay) y el resto generales, distintas cada día y
 * sin repetir las que usó hace poco.
 */
export function localPrompts(date: DayKey, areas: readonly AreaId[], used: readonly string[], count = 3): string[] {
  const recent = new Set(used.slice(0, 30))
  const seed = hash(date)
  const fromAreas = areas.flatMap((a) => AREA_PROMPTS[a] ?? []).filter((p) => !recent.has(p))
  const general = GENERAL_PROMPTS.filter((p) => !recent.has(p))
  const pool = general.length >= count ? general : [...GENERAL_PROMPTS]
  const out: string[] = []
  if (fromAreas.length) out.push(fromAreas[seed % fromAreas.length])
  for (let i = 0; out.length < count && i < pool.length; i++) {
    const p = pool[(seed + i * 7) % pool.length]
    if (!out.includes(p)) out.push(p)
  }
  for (const p of pool) if (out.length < count && !out.includes(p)) out.push(p)
  return out
}
