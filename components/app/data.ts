'use client'

import { useLiveQuery } from 'dexie-react-hooks'
import { dayKey } from '@/lib/dates'
import { db } from '@/lib/store/db'
import { sanitizeCookie, sanitizeRows, sanitizeSetting } from '@/lib/store/sanitize'
import type { Links } from '@/lib/plan/links'
import type { ScreenState } from '@/lib/plan/screen'
import type { StudyState } from '@/lib/plan/study'
import type { GoalIdeas, VisionRead } from '@/lib/plan/vision'
import type { Completion, Cookie, DayLog, Insights, Me, Night, Objective, Task, WeekReview } from '@/lib/model'

export interface AppData {
  today: string
  me: Me | null
  tasks: Task[]
  completions: Completion[]
  days: DayLog[]
  nights: Night[]
  objectives: Objective[]
  reviews: WeekReview[]
  cookie: Cookie | null
  insights: Insights | null
  /** Lo que llega de Axthletics y Finax (D-028 de AXIS). */
  links: Links | null
  /** El tiempo de móvil apuntado y el límite de ahora (lib/plan/screen.ts). */
  screen: ScreenState | null
  /** Deberes, exámenes y trabajos (lib/plan/study.ts). */
  study: StudyState | null
  /** Objetivos que Mentax recomienda para la vida que quieres (lib/plan/vision.ts). */
  goalIdeas: GoalIdeas | null
  /** Lo que Mentax vio en la vida que quieres (lib/plan/vision.ts). */
  visionRead: VisionRead | null
}

/** Datos vivos de la base local; undefined mientras cargan. Las pantallas se actualizan solas al guardar. */
export function useAppData(today: string = dayKey()): AppData | undefined {
  // Todo pasa por el validador: un registro con forma rara se arregla o se ignora, nunca tumba la pantalla.
  const me = useLiveQuery(async () => (sanitizeSetting(await db.settings.get('me'))?.value as Me | undefined) ?? null)
  const tasks = useLiveQuery(async () => sanitizeRows<Task>('tasks', await db.tasks.toArray()))
  const completions = useLiveQuery(async () => sanitizeRows<Completion>('completions', await db.completions.toArray()))
  const days = useLiveQuery(async () => sanitizeRows<DayLog>('days', await db.days.toArray()))
  const nights = useLiveQuery(async () => sanitizeRows<Night>('nights', await db.nights.toArray()).sort((a, b) => (a.date < b.date ? 1 : -1)))
  const objectives = useLiveQuery(async () => sanitizeRows<Objective>('objectives', await db.objectives.toArray()).sort((a, b) => a.createdAt - b.createdAt))
  const reviews = useLiveQuery(async () => sanitizeRows<WeekReview>('reviews', await db.reviews.toArray()).sort((a, b) => (a.weekStart < b.weekStart ? 1 : -1)))
  const cookie = useLiveQuery(async () => sanitizeCookie(await db.cookies.get(today)), [today])
  const insights = useLiveQuery(async () => ((await db.settings.get('insights'))?.value as Insights | undefined) ?? null)
  const links = useLiveQuery(async () => ((await db.settings.get('links'))?.value as Links | undefined) ?? null)
  const study = useLiveQuery(async () => ((await db.settings.get('study'))?.value as StudyState | undefined) ?? null)
  const visionRead = useLiveQuery(async () => ((await db.settings.get('visionRead'))?.value as VisionRead | undefined) ?? null)
  const goalIdeas = useLiveQuery(async () => ((await db.settings.get('goalIdeas'))?.value as GoalIdeas | undefined) ?? null)
  const screen = useLiveQuery(async () => ((await db.settings.get('screen'))?.value as ScreenState | undefined) ?? null)
  if (me === undefined || !tasks || !completions || !days || !nights || !objectives || !reviews || cookie === undefined || insights === undefined || links === undefined || screen === undefined || study === undefined || goalIdeas === undefined || visionRead === undefined) return undefined
  return { today, me, tasks, completions, days, nights, objectives, reviews, cookie, insights, links, screen, study, goalIdeas, visionRead }
}
