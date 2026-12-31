/**
 * Patrones que Mentax calcula con tus días, sin IA: qué va con tus días buenos, qué hábito se te está cayendo, en qué
 * momento del día te salen las cosas. Antes los buscaba la IA leyendo tus noches, y podía ver lo que no hay.
 *
 * Reglas para no confundir una casualidad con un patrón:
 * - Hacen falta bastantes días de cada lado (`MIN_SIDE`) y una diferencia que se note (`MIN_MOOD`, `MIN_RATE`).
 * - Y que sea difícil que salga por azar (`MIN_T`): se miran varias cosas a la vez, así que se pide más de lo normal.
 * - Se dice que van juntas, nunca que una cause la otra.
 *
 * Con ellos también se propone mejor: `lifts` y `moment` llegan a lib/plan/proposals.ts. Funciones puras; no se guardan.
 */
import { addDays } from '../dates'
import { AREA_LABEL, MOMENTS, type AreaId, type Completion, type DayKey, type DayLog, type Moment, type Night, type Task } from '../model'
import { dayMood } from './journal'
import { completionId, isOn } from './schedule'

/** Hasta dónde mira: lo de hace medio año ya no eres tú. */
const WINDOW = 120
const MIN_SIDE = 8
const MIN_T = 3
/** En puntos de ánimo (de 1 a 5). */
const MIN_MOOD = 0.5
/** En partes hechas (de 0 a 1). */
const MIN_RATE = 0.25
export const MAX_PATTERNS = 4

export interface PatternInput {
  today: DayKey
  tasks: readonly Task[]
  completions: readonly Completion[]
  logs: readonly DayLog[]
  nights: readonly Pick<Night, 'date' | 'mood' | 'reply' | 'entries'>[]
  /** Horas de móvil por día (lib/plan/screen.ts). */
  phone?: Readonly<Record<DayKey, number>>
}

export type PatternKind = 'slipping' | 'mood' | 'phone' | 'routine' | 'moment' | 'after-bad' | 'rooted'

export interface Pattern {
  id: string
  kind: PatternKind
  text: string
}

export interface PatternReport {
  /** Los que merece la pena contar, de más a menos útiles. */
  patterns: Pattern[]
  /** Áreas que van con sus días mejores: se proponen algo antes. */
  lifts: AreaId[]
  /** El momento del día en que claramente le salen más las cosas. */
  moment: Moment | null
}

const NONE: PatternReport = { patterns: [], lifts: [], moment: null }
const mean = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0) / xs.length

/** Diferencia de medias y su t de Welch. La varianza tiene un suelo: con todo «3» y todo «4» no hay certeza infinita. */
export function compare(a: readonly number[], b: readonly number[], floor = 0.25): { diff: number; t: number } | null {
  if (a.length < MIN_SIDE || b.length < MIN_SIDE) return null
  const [ma, mb] = [mean(a), mean(b)]
  const variance = (xs: readonly number[], m: number) => Math.max(floor, xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1))
  return { diff: ma - mb, t: (ma - mb) / Math.sqrt(variance(a, ma) / a.length + variance(b, mb) / b.length) }
}

/** Dos proporciones: lo mismo, para «cuántas veces sale». */
function compareRates(a: { done: number; of: number }, b: { done: number; of: number }, min = MIN_SIDE): { diff: number; z: number } | null {
  if (a.of < min || b.of < min) return null
  const diff = a.done / a.of - b.done / b.of
  const p = (a.done + b.done) / (a.of + b.of)
  const se = Math.sqrt(p * (1 - p) * (1 / a.of + 1 / b.of))
  return { diff, z: se === 0 ? 0 : diff / se }
}

const quote = (title: string) => `«${title.length > 45 ? `${title.slice(0, 44).trimEnd()}…` : title}»`
const MOMENT_TEXT: Record<Moment, string> = { morning: 'por la mañana', afternoon: 'por la tarde', night: 'por la noche' }

export function findPatterns(input: PatternInput): PatternReport {
  const { today, tasks } = input
  const from = addDays(today, -WINDOW)
  const inWindow = (d: DayKey) => d >= from && d < today
  // Si hace poco se le recomendó ayuda, ni un número de rendimiento.
  const helped = (n: PatternInput['nights'][number]) => !!n.reply?.ayuda || !!n.entries?.some((e) => e.reply?.ayuda)
  if (input.nights.some((n) => n.date >= addDays(today, -14) && helped(n))) return NONE

  const done = new Set(input.completions.map((c) => c.id))
  const logs = input.logs.filter((l) => inWindow(l.date) && l.total > 0)
  // Un día sin nada hecho seguramente ni se abrió Mentax: no dice qué cuesta.
  const lived = new Set(logs.filter((l) => l.done > 0).map((l) => l.date))
  const mood = new Map<string, number>(input.nights.filter((n) => inWindow(n.date)).flatMap((n) => { const m = dayMood(n); return m ? [[n.date, m] as const] : [] }))
  const existed = (t: Task, d: DayKey) => t.createdAt <= new Date(`${d}T23:59:59`).getTime()
  const daysOf = (t: Task) => [...lived].filter((d) => isOn(t, d) && existed(t, d))

  const found: (Pattern & { weight: number })[] = []
  const add = (kind: PatternKind, id: string, weight: number, text: string) => found.push({ kind, id: `${kind}:${id}`, weight, text })

  // 1. Un hábito que hacía y se está cayendo, o que ya sale solo.
  const habits = tasks.filter((t) => !t.once)
  for (const t of habits) {
    const days = daysOf(t)
    const rate = (list: readonly DayKey[]) => ({ done: list.filter((d) => done.has(completionId(t.id, d))).length, of: list.length })
    const lately = rate(days.filter((d) => d >= addDays(today, -14)))
    const before = rate(days.filter((d) => d < addDays(today, -14) && d >= addDays(today, -56)))
    const drop = compareRates(before, lately, 6)
    if (drop && before.done / before.of >= 0.6 && drop.diff >= 0.35 && drop.z >= 2.3)
      add('slipping', t.id, 10 + drop.diff, `${quote(t.title)} se te está cayendo: lo hacías casi siempre y en las dos últimas semanas, ${lately.done} de ${lately.of}. Hazlo más pequeño o cámbialo de hora antes de dejarlo.`)
    const recent = rate(days.filter((d) => d >= addDays(today, -42)))
    if (recent.of >= 25 && recent.done / recent.of >= 0.9) add('rooted', t.id, 1, `${quote(t.title)} ya te sale solo: ${recent.done} de las últimas ${recent.of} veces. Buen momento para sumar algo nuevo detrás.`)
  }

  // 2. Qué va con sus días mejores: cada hábito y cada área.
  const moodOf = (days: readonly DayKey[]) => days.flatMap((d) => mood.get(d) ?? [])
  for (const t of habits) {
    const days = daysOf(t)
    const [yes, no] = [days.filter((d) => done.has(completionId(t.id, d))), days.filter((d) => !done.has(completionId(t.id, d)))].map(moodOf)
    const c = compare(yes, no)
    if (c && c.diff >= MIN_MOOD && c.t >= MIN_T) add('mood', t.id, 5 + c.t / 10, `Los días que haces ${quote(t.title)} suelen ser mejores para ti que los que no (visto en ${yes.length + no.length} días).`)
  }
  const lifts: AreaId[] = []
  for (const area of new Set(tasks.flatMap((t) => t.area ?? []))) {
    const own = tasks.filter((t) => t.area === area)
    const split = (want: boolean) => moodOf([...lived].filter((d) => {
      const due = own.filter((t) => isOn(t, d) && existed(t, d))
      return due.length > 0 && due.some((t) => done.has(completionId(t.id, d))) === want
    }))
    const [yes, no] = [split(true), split(false)]
    const c = compare(yes, no)
    if (!c || c.diff < MIN_MOOD || c.t < MIN_T) continue
    lifts.push(area)
    // Si ya lo dice uno de sus hábitos, no se repite con el área.
    if (!own.some((t) => found.some((f) => f.id === `mood:${t.id}`))) add('mood', area, 4.5 + c.t / 10, `Cuando haces algo de ${AREA_LABEL[area].toLowerCase()}, el día suele irte mejor (visto en ${yes.length + no.length} días).`)
  }

  // 3. El móvil: sus días de más, frente a sus días de menos.
  const hours = Object.entries(input.phone ?? {}).filter(([d, h]) => inWindow(d) && mood.has(d) && Number.isFinite(h))
  if (hours.length >= MIN_SIDE * 2) {
    const sorted = hours.map(([, h]) => h).sort((a, b) => a - b)
    const middle = sorted[Math.floor(sorted.length / 2)]
    const c = compare(hours.filter(([, h]) => h < middle).map(([d]) => mood.get(d)!), hours.filter(([, h]) => h >= middle).map(([d]) => mood.get(d)!))
    if (c && c.diff >= MIN_MOOD && c.t >= MIN_T) add('phone', 'mood', 6, `Los días que pasas de ${String(middle).replace('.', ',')} h de móvil suelen ser peores para ti que los demás (visto en ${hours.length} días).`)
  }

  // 4. La rutina entera y el ánimo; y lo que pasa el día después de uno malo.
  const pct = new Map(logs.filter((l) => l.done > 0).map((l) => [l.date, l.done / l.total]))
  const both = [...pct].filter(([d]) => mood.has(d))
  const c = compare(both.filter(([, p]) => p >= 0.6).map(([d]) => mood.get(d)!), both.filter(([, p]) => p < 0.6).map(([d]) => mood.get(d)!))
  if (c && c.diff >= MIN_MOOD && c.t >= MIN_T) add('routine', 'mood', 4, `Cuando cumples más de la mitad larga de tu plan, sueles acabar mejor el día (visto en ${both.length} días).`)
  const next = (bad: boolean) => [...mood].filter(([, m]) => m <= 2 === bad).flatMap(([d]) => pct.get(addDays(d, 1)) ?? [])
  const after = compare(next(false), next(true), 0.02)
  if (after && after.diff >= 0.15 && after.t >= MIN_T) add('after-bad', 'pct', 5.5, 'Después de un día malo, al siguiente haces bastante menos de tu plan. Esos días cuenta con poco: una sola cosa ya vale.')

  // 5. A qué hora le salen las cosas.
  const byMoment = MOMENTS.map((m) => {
    let [ok, of] = [0, 0]
    for (const t of tasks) if (t.moment === m) for (const d of daysOf(t)) {
      of += 1
      if (done.has(completionId(t.id, d))) ok += 1
    }
    return { m, done: ok, of }
  }).filter((x) => x.of >= 15).sort((a, b) => b.done / b.of - a.done / a.of)
  let moment: Moment | null = null
  if (byMoment.length >= 2) {
    const [top, second, low] = [byMoment[0], byMoment[1], byMoment.at(-1)!]
    const gap = compareRates(top, low)
    if (gap && gap.diff >= MIN_RATE && gap.z >= MIN_T) {
      const p = (x: typeof top) => Math.round((x.done / x.of) * 100)
      add('moment', top.m, 7, `Lo que pones ${MOMENT_TEXT[top.m]} te sale mucho más (${p(top)} %) que lo de ${MOMENT_TEXT[low.m].replace('por ', '')} (${p(low)} %). Si algo te importa, ponlo ahí.`)
      // Para decidir a qué hora proponer hace falta que gane también al segundo.
      if (top.done / top.of - second.done / second.of >= 0.1) moment = top.m
    }
  }

  // De cada tipo, el más claro; y como mucho dos de ánimo.
  const seen = new Map<PatternKind, number>()
  const patterns = found
    .sort((a, b) => b.weight - a.weight || (a.id < b.id ? -1 : 1))
    .filter((p) => {
      const n = seen.get(p.kind) ?? 0
      seen.set(p.kind, n + 1)
      return n < (p.kind === 'mood' ? 2 : 1)
    })
    .slice(0, MAX_PATTERNS)
    .map(({ id, kind, text }) => ({ id, kind, text }))
  return { patterns, lifts, moment }
}
