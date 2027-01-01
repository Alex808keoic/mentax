/**
 * Validación de los registros que entran o se leen de la base (auditoría 2026-12, D-1). Un registro con forma
 * rara (de la nube, de una copia, de otra versión) se arregla si se puede o se descarta, en vez de tumbar una
 * pantalla. Funciones puras: lo que devuelven es seguro para la app; `null` = descartar.
 */
import type { ActiveBox, BusySlot, ChatLine, Completion, Cookie, DayLog, DayPlan, JournalEntry, Mood, Night, NightReply, Objective, PlanItem, Task, TimeBox, WeekReview } from '../model'
import type { Rejection } from '../plan/feedback'
import { FEELINGS, MAX_FEELINGS } from '../plan/journal'

type Rec = Record<string, unknown>
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback)
const num = (v: unknown, fallback = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback)
export const isDayKey = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))
const oneOf = <T extends string | number>(v: unknown, options: readonly T[], fallback: T): T => (options.includes(v as T) ? (v as T) : fallback)

function reply(v: unknown): NightReply | undefined {
  if (!isRec(v)) return undefined
  const mensaje = str(v.mensaje)
  if (!mensaje.trim()) return undefined
  const animo = typeof v.animo === 'number' && v.animo >= 1 && v.animo <= 5 ? (Math.round(v.animo) as Mood) : null
  return { mensaje, pregunta: typeof v.pregunta === 'string' && v.pregunta.trim() ? v.pregunta : null, frase: str(v.frase), animo, ayuda: typeof v.ayuda === 'string' && v.ayuda.trim() ? v.ayuda : null, createdAt: num(v.createdAt) }
}

function chat(v: unknown): ChatLine[] {
  if (!Array.isArray(v)) return []
  return v.filter(isRec).filter((l) => typeof l.text === 'string' && (l.role === 'me' || l.role === 'mentax')).map((l) => ({ role: l.role as ChatLine['role'], text: l.text as string, at: num(l.at) }))
}

const prompt = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null)

/** Las preguntas que fue abriendo y si la entrada es solo para ti. */
function pageExtras(v: Rec): Pick<JournalEntry, 'guide' | 'private'> {
  const guide = Array.isArray(v.guide) ? v.guide.filter((q): q is string => typeof q === 'string' && !!q.trim()).slice(0, 5) : []
  return { ...(guide.length ? { guide } : {}), ...(v.private === true ? { private: true } : {}) }
}

/** Cómo dice que ha ido el día y lo que ha sentido. */
function howItWent(v: Rec): Pick<Night, 'mood' | 'feelings'> {
  const mood = typeof v.mood === 'number' && v.mood >= 1 && v.mood <= 5 ? (Math.round(v.mood) as Mood) : null
  const feelings = Array.isArray(v.feelings) ? FEELINGS.filter((f) => (v.feelings as unknown[]).includes(f)).slice(0, MAX_FEELINGS) : []
  return { ...(mood ? { mood } : {}), ...(feelings.length ? { feelings } : {}) }
}

function entries(v: unknown): JournalEntry[] {
  if (!Array.isArray(v)) return []
  return v
    .filter(isRec)
    .filter((e) => typeof e.text === 'string' && e.text.trim())
    .map((e, i) => {
      const r = reply(e.reply)
      return { id: str(e.id, `e${i}`), prompt: prompt(e.prompt), ...pageExtras(e), text: e.text as string, minutes: oneOf(e.minutes, [2, 5, 0] as const, 5), ...(r ? { reply: r } : {}), chat: chat(e.chat), createdAt: num(e.createdAt) }
    })
}

export function sanitizeNight(v: unknown): Night | null {
  if (!isRec(v) || !isDayKey(v.date)) return null
  const r = reply(v.reply)
  const p = prompt(v.prompt)
  const list = entries(v.entries)
  return { date: v.date, text: str(v.text), minutes: oneOf(v.minutes, [2, 5, 0] as const, 5), ...howItWent(v), ...(p ? { prompt: p } : {}), ...pageExtras(v), ...(r ? { reply: r } : {}), chat: chat(v.chat), ...(list.length ? { entries: list } : {}), createdAt: num(v.createdAt), updatedAt: num(v.updatedAt) }
}

export function sanitizeTask(v: unknown): Task | null {
  if (!isRec(v) || typeof v.id !== 'string' || !str(v.title).trim()) return null
  const days = Array.isArray(v.days) && v.days.length === 7 ? v.days.map(Boolean) : [true, true, true, true, true, true, true]
  return { ...(v as unknown as Task), title: str(v.title), desc: str(v.desc), moment: oneOf(v.moment, ['morning', 'afternoon', 'night'] as const, 'morning'), days, origin: oneOf(v.origin, ['mine', 'mentax', 'goal'] as const, 'mine'), ...(isDayKey(v.once) ? { once: v.once } : { once: undefined }), createdAt: num(v.createdAt), updatedAt: num(v.updatedAt) }
}

export function sanitizeCompletion(v: unknown): Completion | null {
  if (!isRec(v) || typeof v.id !== 'string' || typeof v.taskId !== 'string' || !isDayKey(v.date)) return null
  return { id: v.id, taskId: v.taskId, date: v.date, at: num(v.at) }
}

export function sanitizeDay(v: unknown): DayLog | null {
  if (!isRec(v) || !isDayKey(v.date)) return null
  const total = Math.max(0, Math.round(num(v.total)))
  return { date: v.date, total, done: Math.min(total, Math.max(0, Math.round(num(v.done)))), proposed: v.proposed === true, updatedAt: num(v.updatedAt) }
}

export function sanitizeObjective(v: unknown): Objective | null {
  if (!isRec(v) || typeof v.id !== 'string' || !str(v.title).trim()) return null
  return { ...(v as unknown as Objective), title: str(v.title), kind: oneOf(v.kind, ['date', 'count'] as const, 'date'), horizon: oneOf(v.horizon, ['short', 'medium', 'long'] as const, 'short'), status: oneOf(v.status, ['active', 'done'] as const, 'active'), createdAt: num(v.createdAt), updatedAt: num(v.updatedAt) }
}

export function sanitizeReview(v: unknown): WeekReview | null {
  if (!isRec(v) || !isDayKey(v.weekStart) || !isRec(v.stats)) return null
  const goals = Array.isArray(v.nextGoals) ? v.nextGoals.filter(isRec).filter((g) => typeof g.id === 'string' && typeof g.text === 'string').map((g) => ({ ...(g as unknown as WeekReview['nextGoals'][number]), done: g.done === true })) : []
  return { ...(v as unknown as WeekReview), selfText: str(v.selfText), nextText: str(v.nextText), nextGoals: goals, createdAt: num(v.createdAt), updatedAt: num(v.updatedAt) }
}

export function sanitizeCookie(v: unknown): Cookie | null {
  if (!isRec(v) || !isDayKey(v.date) || !str(v.phrase).trim()) return null
  return { ...(v as unknown as Cookie), phrase: str(v.phrase) }
}

const text = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v : undefined)
const minutesOf = (v: unknown, fallback: number) => Math.min(600, Math.max(1, Math.round(num(v, fallback))))
/** Una hora del día en minutos; null si no lo es. */
const clockOf = (v: unknown): number | null => (typeof v === 'number' && v >= 0 && v <= 1440 ? Math.round(v) : null)

/** Lo común de una caja: de qué es. Sin eso no sirve. */
function boxBase(v: Rec) {
  if (typeof v.id !== 'string' || !isDayKey(v.date) || typeof v.refId !== 'string' || !str(v.title).trim()) return null
  const group = text(v.group)
  const planId = text(v.planId)
  return { id: v.id, date: v.date, source: oneOf(v.source, ['task', 'study'] as const, 'task'), refId: v.refId, title: str(v.title), ...(group ? { group } : {}), ...(planId ? { planId } : {}), goal: str(v.goal), minutes: minutesOf(v.minutes, 25), mode: oneOf(v.mode, ['soft', 'hard'] as const, 'soft'), startedAt: num(v.startedAt) }
}

export function sanitizeBox(v: unknown): TimeBox | null {
  const base = isRec(v) ? boxBase(v) : null
  if (!base || !isRec(v)) return null
  return { ...base, spent: minutesOf(v.spent, base.minutes), result: oneOf(v.result, ['done', 'almost', 'missing'] as const, 'missing'), endedAt: num(v.endedAt, base.startedAt) }
}

/** La caja en marcha (ajuste `activeBox`). */
export function sanitizeActiveBox(v: unknown): ActiveBox | null {
  const base = isRec(v) ? boxBase(v) : null
  if (!base || !isRec(v)) return null
  const color = text(v.color)
  return { ...base, ...(color ? { color } : {}), extra: Math.max(0, num(v.extra)), runningSince: typeof v.runningSince === 'number' && Number.isFinite(v.runningSince) ? v.runningSince : null, elapsed: Math.max(0, num(v.elapsed)) }
}

/** El plan de la tarde (ajuste `dayPlan`). */
export function sanitizePlan(v: unknown): DayPlan | null {
  if (!isRec(v) || !isDayKey(v.date) || !Array.isArray(v.items)) return null
  const from = clockOf(v.from)
  const to = clockOf(v.to)
  if (from === null || to === null) return null
  const items = v.items.filter(isRec).flatMap((i): PlanItem[] => {
    const start = clockOf(i.start)
    if (start === null || typeof i.id !== 'string' || typeof i.refId !== 'string') return []
    return [{ id: i.id, source: oneOf(i.source, ['task', 'study'] as const, 'task'), refId: i.refId, minutes: minutesOf(i.minutes, 25), start }]
  })
  return { date: v.date, from, to, items, createdAt: num(v.createdAt) }
}

/** Lo que ya tienes a una hora (ajuste `busy`). */
export function sanitizeBusy(v: unknown): BusySlot[] {
  if (!Array.isArray(v)) return []
  return v.filter(isRec).flatMap((s): BusySlot[] => {
    const from = clockOf(s.from)
    const to = clockOf(s.to)
    if (from === null || to === null || to <= from || typeof s.id !== 'string' || !str(s.title).trim()) return []
    const days = Array.isArray(s.days) && s.days.length === 7 ? s.days.map(Boolean) : [false, false, false, false, false, false, false]
    const color = typeof s.color === 'string' && /^#[0-9a-f]{6}$/i.test(s.color) ? s.color : undefined
    const skip = Array.isArray(s.skip) ? s.skip.filter(isDayKey) : []
    return [{ id: s.id, title: str(s.title), from, to, days, ...(isDayKey(s.once) ? { once: s.once } : {}), ...(color ? { color } : {}), ...(skip.length ? { skip } : {}) }]
  })
}

/** Lo que ha dicho que no quiere que le proponga (lib/plan/feedback.ts). */
export function sanitizeRejections(v: unknown): Rejection[] {
  if (!Array.isArray(v)) return []
  return v.filter(isRec).flatMap((r): Rejection[] => {
    if (typeof r.id !== 'string' || !str(r.title).trim() || !isDayKey(r.date)) return []
    return [{ id: r.id, title: str(r.title), kind: r.kind === 'never' ? 'never' : 'today', date: r.date, ...(typeof r.templateId === 'string' ? { templateId: r.templateId } : {}), ...(typeof r.area === 'string' ? { area: r.area as Rejection['area'] } : {}), ...(typeof r.objectiveId === 'string' ? { objectiveId: r.objectiveId } : {}) }]
  })
}

/** Un ajuste: la clave tiene que ser texto. El de «quién eres» se completa si le falta algo. */
export function sanitizeSetting(v: unknown): { key: string; value: unknown } | null {
  if (!isRec(v) || typeof v.key !== 'string') return null
  if (v.key !== 'me') return { key: v.key, value: v.value }
  const me = v.value
  if (!isRec(me) || !str(me.name).trim()) return null
  const age = num(me.age, Number.NaN)
  return { key: 'me', value: { ...me, age: Number.isFinite(age) && age > 0 && age < 120 ? Math.round(age) : 18, areas: Array.isArray(me.areas) ? me.areas.filter((a) => typeof a === 'string') : [], directness: Math.min(5, Math.max(1, Math.round(num(me.directness, 4)))) } }
}

/** El validador de cada tabla de la base. */
export const SANITIZERS: Record<string, (v: unknown) => unknown> = {
  settings: sanitizeSetting,
  tasks: sanitizeTask,
  completions: sanitizeCompletion,
  days: sanitizeDay,
  nights: sanitizeNight,
  objectives: sanitizeObjective,
  reviews: sanitizeReview,
  cookies: sanitizeCookie,
  boxes: sanitizeBox,
}

/** Limpia una lista de registros de una tabla: arregla lo que se puede y quita lo que no. */
export function sanitizeRows<T>(table: string, rows: readonly unknown[]): T[] {
  const fix = SANITIZERS[table]
  if (!fix) return rows as T[]
  return rows.map(fix).filter((r): r is T => r !== null)
}
