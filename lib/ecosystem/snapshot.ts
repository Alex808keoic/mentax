/**
 * Resúmenes semanales para la app AXIS (contrato axis.snapshot.v1).
 *
 * Función pura: recibe las noches y los objetivos y devuelve un snapshot por semana, desde la primera con
 * alguna noche escrita hasta la actual. Solo números de las métricas activadas; el único texto posible son los
 * títulos de los objetivos, y solo si el usuario lo permitió. Nunca lo que escribes ni lo que contesta Mentax.
 *
 * Las claves son las del contrato (no se pueden cambiar sin tocar el repo de AXIS); en el nuevo Mentax:
 * - entries_count / days_with_entry: noches escritas (una por día).
 * - mood_avg / mood_min / moodDays: el ánimo que Mentax lee de cada noche (1–5).
 * - writing_minutes: el tiempo que elegiste para cada noche («sin prisa» se estima por lo escrito).
 * - goals_active / goals_completed: tus objetivos.
 * - routine_pct / streak_days / routineDays: el % de la rutina de la semana, la racha al cerrarla y el % de cada
 *   día, los mismos que enseñan el repaso del domingo y «Tú» (D-029 de AXIS).
 */
import { addDays, weekStart } from '../dates'
import type { DayKey, DayLog, Night, Objective } from '../model'
import { dayMood } from '../plan/journal'
import { weekStats } from '../plan/week'
import { SNAPSHOT_SCHEMA, type MetricValue, type Snapshot, type SnapshotGoal } from './contract'
import type { EcosystemSharing, MentaxMetric } from './sharing'

export type SnapshotNight = Pick<Night, 'date' | 'text' | 'minutes' | 'mood'> & { reply?: Pick<NonNullable<Night['reply']>, 'animo'> }

export type SnapshotDayLog = Pick<DayLog, 'date' | 'done' | 'total'>

export interface SnapshotInput {
  nights: SnapshotNight[]
  objectives: Objective[]
  /** Lo hecho del plan de cada día (la rutina). Opcional: sin él no hay rutina ni racha. */
  logs?: readonly SnapshotDayLog[]
  sharing: { metrics: readonly MentaxMetric[]; goalTitles: EcosystemSharing['goalTitles'] }
  today: DayKey
  generatedAt: string
  appVersion: string
}

const dayOf = (ms: number): DayKey => {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const written = (n: SnapshotNight) => n.text.trim().length > 0
/** El ánimo que dice la persona cuenta aunque ese día no escribiera; el que lee la IA, solo si hay texto. */
const moodOf = (n: SnapshotNight) => (written(n) || n.mood ? dayMood(n) : null)

/** Minutos de una noche: a unas 15 palabras por minuto (mínimo 1). Las antiguas guardan los que se eligieron. */
export function nightMinutes(n: SnapshotNight): number {
  if (n.minutes === 2 || n.minutes === 5) return n.minutes
  const words = n.text.trim().split(/\s+/).filter(Boolean).length
  return Math.max(1, Math.round(words / 15))
}

/** La rutina de una semana tal como la ve el repaso del domingo: hasta hoy si está en curso. */
function routineOf(week: DayKey, input: SnapshotInput) {
  const logs = (input.logs ?? []).map((l) => ({ ...l, proposed: false, updatedAt: 0 }))
  return weekStats({ weekStart: week, today: input.today, logs, tasks: [], completions: [], weekGoals: [] })
}

function weekMetrics(week: DayKey, input: SnapshotInput): Partial<Record<MentaxMetric, MetricValue>> {
  const end = addDays(week, 6)
  const routine = routineOf(week, input)
  const nights = input.nights.filter((n) => written(n) && n.date >= week && n.date <= end)
  const moods = input.nights.filter((n) => n.date >= week && n.date <= end).map(moodOf).filter((m): m is NonNullable<typeof m> => m !== null)
  const createdBy = (o: Objective) => dayOf(o.createdAt) <= end
  const doneIn = (o: Objective) => o.status === 'done' && o.doneAt !== undefined && dayOf(o.doneAt) >= week && dayOf(o.doneAt) <= end
  const stillOpenAt = (o: Objective) => o.status !== 'done' || (o.doneAt !== undefined && dayOf(o.doneAt) > end)

  const all: Record<MentaxMetric, () => MetricValue> = {
    entries_count: () => ({ value: nights.length }),
    days_with_entry: () => ({ value: new Set(nights.map((n) => n.date)).size }),
    mood_avg: () => (moods.length > 0 ? { value: Math.round((moods.reduce((a, b) => a + b, 0) / moods.length) * 10) / 10, n: moods.length } : { value: null, n: 0 }),
    mood_min: () => ({ value: moods.length > 0 ? Math.min(...moods) : null }),
    writing_minutes: () => ({ value: nights.reduce((sum, n) => sum + nightMinutes(n), 0) }),
    goals_active: () => ({ value: input.objectives.filter((o) => createdBy(o) && stillOpenAt(o)).length }),
    goals_completed: () => ({ value: input.objectives.filter(doneIn).length }),
    // Sin plan ningún día, no hay rutina que medir: «sin datos», nunca 0 %.
    routine_pct: () => ({ value: routine.pct, n: routine.days.filter((d) => d.pct !== null).length }),
    streak_days: () => ({ value: routine.pct === null && routine.streak === 0 ? null : routine.streak }),
  }

  const metrics: Partial<Record<MentaxMetric, MetricValue>> = {}
  for (const key of input.sharing.metrics) metrics[key] = all[key]()
  return metrics
}

/** El ánimo de cada noche de la semana, para que AXIS lo dibuje día a día. */
function moodDays(week: DayKey, input: SnapshotInput): { date: DayKey; mood: number }[] {
  const end = addDays(week, 6)
  return input.nights
    .filter((n) => n.date >= week && n.date <= end)
    .sort((a, b) => a.date.localeCompare(b.date))
    .flatMap((n) => {
      const mood = moodOf(n)
      return mood ? [{ date: n.date, mood }] : []
    })
}

function progressOf(o: Objective): number {
  if (o.status === 'done') return 1
  if (o.kind === 'count' && o.target) return Math.min(1, Math.max(0, (o.current ?? 0) / o.target))
  return 0
}

/** Los objetivos de hoy, solo si se permitieron los títulos. Solo van en la semana actual. */
function currentGoals(input: SnapshotInput): SnapshotGoal[] {
  if (!input.sharing.goalTitles) return []
  return input.objectives.map((o) => ({ id: o.id, title: o.title.trim().slice(0, 120) || 'Objetivo', progress: progressOf(o), status: o.status === 'done' ? 'completed' : 'active' }))
}

/** El % de la rutina de cada día con plan de la semana, para que AXIS dibuje la semana día a día. */
function routineDays(week: DayKey, input: SnapshotInput): { date: DayKey; pct: number }[] {
  return routineOf(week, input).days.filter((d): d is { date: DayKey; pct: number } => d.pct !== null)
}

function firstWeek(input: SnapshotInput): DayKey {
  const routine = input.sharing.metrics.includes('routine_pct') || input.sharing.metrics.includes('streak_days')
  const logDays = routine ? (input.logs ?? []).filter((l) => l.total > 0).map((l) => l.date) : []
  const dates = [...input.nights.filter(written).map((n) => n.date), ...logDays].filter((d) => d <= input.today)
  return weekStart(dates.length > 0 ? dates.reduce((a, b) => (a < b ? a : b)) : input.today)
}

export function buildWeeklySnapshots(input: SnapshotInput): Snapshot[] {
  const current = weekStart(input.today)
  const snapshots: Snapshot[] = []
  for (let week = firstWeek(input); week <= current; week = addDays(week, 7)) {
    snapshots.push({
      schema: SNAPSHOT_SCHEMA,
      app: 'mentax',
      appVersion: input.appVersion,
      weekStart: week,
      complete: addDays(week, 6) < input.today,
      generatedAt: input.generatedAt,
      metrics: weekMetrics(week, input),
      goals: week === current ? currentGoals(input) : [],
      ...(week === current && input.sharing.metrics.includes('mood_avg') ? { moodDays: moodDays(week, input) } : {}),
      ...(input.sharing.metrics.includes('routine_pct') ? { routineDays: routineDays(week, input) } : {}),
    })
  }
  return snapshots
}
