/**
 * Base de datos local del nuevo Mentax (Dexie sobre IndexedDB, base «mentax-app»). Nada sale del dispositivo
 * salvo lo que se envía a la IA y, si la persona lo activa, la copia en la nube y los resúmenes para AXIS.
 *
 * El Mentax anterior guardaba sus datos en otra base («mentax»); `lib/store/legacy.ts` permite descargarlos
 * y borrarlos.
 */
import Dexie, { type Table } from 'dexie'
import { ALL_DAYS, completionId, dayProgress } from '../plan/schedule'
import { areaNote, firstTaskFor, proposeDay, TEMPLATES, WEEK_TEMPLATE, type ProposalDraft, type ProposalHistory, type ProposeInput } from '../plan/proposals'
import { dayFacts, type DayFacts } from '../plan/day-facts'
import { addSlot, changeSlot, dropSlot, nowMinutes, withItems, withoutItem, type SlotScope } from '../plan/dayplan'
import { addRejection, forgive, sameIdea, type Rejection } from '../plan/feedback'
import { currentWeekGoals } from '../plan/review'
import { extraFor, withoutCovered, type Links } from '../plan/links'
import { findPatterns, type PatternReport } from '../plan/patterns'
import { areaProposalsFor, DIRECTNESS_FOR, firstTasksFor, type Profile } from '../plan/profile'
import { easyAreas, keepAreas, preferredByArea, preferredTemplates, SCREEN_TEMPLATE, screenGoalHours } from '../plan/area-questions'
import { forget, type Memory } from '../plan/memory'
import { addSubject, editSubject, EMPTY_STUDY, removeSubject, toggleStudy, type StudyItem, type StudyRegion, type StudyState, type StudySubject } from '../plan/study'
import { PUSHUPS_COVERS, pushupsTask } from '../plan/pushups'
import { addDays, dayKey } from '../dates'
import { dismissIdea, MAX_VISION, type GoalIdea, type GoalIdeas, type VisionRead } from '../plan/vision'
import { isScreenTitle, logScreenHours, screenStateFor, screenTaskTitle, type ScreenState } from '../plan/screen'
import { boxCounts, extend, pause, resume } from '../plan/timebox'
import { sanitizeActiveBox, sanitizeBusy, sanitizePlan, sanitizeRejections } from './sanitize'
import type { ActiveBox, AreaId, BoxMode, BoxTarget, BusySlot, ChatLine, Completion, Horizon, Cookie, DayKey, DayLog, DayPlan, GoalCheck, Insights, Me, Moment, Mood, Night, NightMinutes, NightReply, Objective, PlanItem, Task, TimeBox, WeekReview } from '../model'

export interface SettingRow {
  key: string
  value: unknown
}

class MentaxAppDB extends Dexie {
  settings!: Table<SettingRow, string>
  tasks!: Table<Task, string>
  completions!: Table<Completion, string>
  days!: Table<DayLog, DayKey>
  nights!: Table<Night, DayKey>
  objectives!: Table<Objective, string>
  reviews!: Table<WeekReview, DayKey>
  cookies!: Table<Cookie, DayKey>
  boxes!: Table<TimeBox, string>

  constructor() {
    super('mentax-app')
    this.version(1).stores({
      settings: 'key',
      tasks: 'id, once, origin, objectiveId',
      completions: 'id, date, taskId',
      days: 'date',
      nights: 'date',
      objectives: 'id, status',
      reviews: 'weekStart',
      cookies: 'date',
    })
    // Las cajas de tiempo (lib/plan/timebox.ts).
    this.version(2).stores({ boxes: 'id, date, refId' })
  }
}

export const db = new MentaxAppDB()
/** Id único. `crypto.randomUUID` solo existe con https o localhost; probando por la wifi (http) se usa la alternativa. */
export const newId = (): string =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}-${Math.random().toString(36).slice(2, 10)}`

// ── Quién eres ──────────────────────────────────────────

export const DEFAULT_DIRECTNESS = 4

export async function getMe(): Promise<Me | null> {
  const row = await db.settings.get('me')
  return (row?.value as Me | undefined) ?? null
}

export async function saveMe(me: Omit<Me, 'createdAt' | 'updatedAt' | 'directness'> & { directness?: number }): Promise<void> {
  const now = Date.now()
  const current = await getMe()
  const value: Me = {
    // Lo que no se cambia aquí (las respuestas iniciales al editar el perfil) se conserva.
    ...current,
    ...me,
    name: me.name.trim(),
    age: Math.round(me.age),
    directness: clampDirectness(me.directness ?? current?.directness ?? DEFAULT_DIRECTNESS),
    createdAt: current?.createdAt ?? now,
    updatedAt: now,
  }
  await db.settings.put({ key: 'me', value })
  await syncScreenTask(value)
}

/**
 * Si quiere quitar malos hábitos y dijo cuánto quiere estar con el móvil, una tarea fija cada noche:
 * «Menos de 2 h de móvil hoy». Se crea, se actualiza al cambiar la respuesta y se quita si ya no aplica.
 */
async function syncScreenTask(me: Me): Promise<void> {
  const hours = screenGoalHours(me.areas, me.areaAnswers)
  const current = (await db.tasks.toArray()).find((t) => t.templateId === SCREEN_TEMPLATE && !t.once)
  const now = Date.now()
  if (hours === null) {
    if (current) await db.tasks.delete(current.id)
    return
  }
  const state = screenStateFor(await getScreen(), me.areaAnswers?.habits?.screen?.[0], hours)
  await db.settings.put({ key: 'screen', value: state })
  await renameScreenTask(state.limit)
  if (current) return
  const title = screenTaskTitle(state.limit)
  await db.tasks.add({ id: newId(), title, desc: 'Lo puedes mirar en los Ajustes del móvil, en «Bienestar digital».', moment: 'night', days: [...ALL_DAYS], origin: 'mentax', area: 'habits', templateId: SCREEN_TEMPLATE, level: 'normal', note: 'Para quitarte un mal hábito · lo que tú elegiste', createdAt: now, updatedAt: now })
}

/** Lo que Mentax recuerda de ti (lib/plan/memory.ts). */
export async function getMemory(): Promise<Memory | null> {
  return ((await db.settings.get('memory'))?.value as Memory | undefined) ?? null
}

export async function saveMemory(memory: Memory): Promise<void> {
  await db.settings.put({ key: 'memory', value: memory })
}

// ── La vida que quieres ─────────────────────────────────

/** Guarda «¿Qué vida quieres tener?» (vacío la borra). */
export async function saveVision(text: string): Promise<void> {
  const me = await getMe()
  if (!me) return
  const clean = text.trim().slice(0, MAX_VISION)
  const { vision: _old, ...rest } = me
  void _old
  await db.settings.put({ key: 'me', value: { ...rest, ...(clean ? { vision: clean } : {}), updatedAt: Date.now() } })
}

export async function getVisionRead(): Promise<VisionRead | null> {
  return ((await db.settings.get('visionRead'))?.value as VisionRead | undefined) ?? null
}

export async function saveVisionRead(read: VisionRead): Promise<void> {
  await db.settings.put({ key: 'visionRead', value: read })
}

export async function getGoalIdeas(): Promise<GoalIdeas | null> {
  return ((await db.settings.get('goalIdeas'))?.value as GoalIdeas | undefined) ?? null
}

export async function saveGoalIdeas(ideas: GoalIdeas): Promise<void> {
  await db.settings.put({ key: 'goalIdeas', value: ideas })
}

/** «No me interesa»: se quita y no se vuelve a proponer. */
export async function dismissGoalIdea(id: string): Promise<void> {
  const ideas = await getGoalIdeas()
  if (ideas) await saveGoalIdeas(dismissIdea(ideas, id))
}

/** «Añadir»: pasa a ser un objetivo suyo. */
export async function acceptGoalIdea(idea: GoalIdea): Promise<void> {
  await saveObjective({ title: idea.title, horizon: idea.horizon, kind: 'date' })
  const ideas = await getGoalIdeas()
  if (ideas) await saveGoalIdeas({ ...ideas, items: ideas.items.filter((i) => i.id !== idea.id) })
}

/** Olvida una cosa, o todo (sin id). */
export async function forgetMemory(id?: string): Promise<void> {
  const memory = await getMemory()
  if (!memory) return
  await saveMemory(id ? forget(memory, id) : { items: [], updatedAt: Date.now() })
}

export async function getScreen(): Promise<ScreenState | null> {
  return ((await db.settings.get('screen'))?.value as ScreenState | undefined) ?? null
}

/** El nombre de la tarea del móvil sigue al límite (si la renombraste tú, se respeta tu nombre). */
async function renameScreenTask(limit: number): Promise<void> {
  const task = (await db.tasks.toArray()).find((t) => t.templateId === SCREEN_TEMPLATE && !t.once)
  const title = screenTaskTitle(limit)
  if (task && task.title !== title && isScreenTitle(task.title)) await db.tasks.update(task.id, { title, updatedAt: Date.now() })
}

/**
 * Apunta cuánto has estado hoy con el móvil: marca la tarea si has cumplido (o la desmarca si no) y ajusta el
 * límite (baja 30 min tras 3 días cumpliendo; sube si cuesta).
 */
export async function logScreen(taskId: string, date: DayKey, hours: number): Promise<{ met: boolean; change: 'down' | 'up' | null; limit: number; before: number } | null> {
  const state = await getScreen()
  if (!state) return null
  const before = state.limit
  const result = logScreenHours(state, date, hours)
  await db.settings.put({ key: 'screen', value: result.state })
  const id = completionId(taskId, date)
  if (result.met) await db.completions.put({ id, taskId, date, at: Date.now() })
  else await db.completions.delete(id)
  if (result.change) await renameScreenTask(result.state.limit)
  await refreshDay(date)
  return { met: result.met, change: result.change, limit: result.state.limit, before }
}

/** Mentax ajusta solo lo directa que es la IA (1–5), según cómo le va a la persona. */
export async function setDirectness(level: number): Promise<void> {
  const me = await getMe()
  if (me) await db.settings.put({ key: 'me', value: { ...me, directness: clampDirectness(level), updatedAt: Date.now() } })
}

const clampDirectness = (n: number) => Math.max(1, Math.min(5, Math.round(Number.isFinite(n) ? n : DEFAULT_DIRECTNESS)))

export async function getSetting<T>(key: string): Promise<T | undefined> {
  return (await db.settings.get(key))?.value as T | undefined
}

export async function putSetting(key: string, value: unknown): Promise<void> {
  await db.settings.put({ key, value })
}

/** Las primeras tareas fijas (cada día) al terminar las preguntas iniciales: una por área, hasta 4. */
export const FIRST_TASKS_MAX = 4

export async function finishOnboarding(input: { name: string; age: number; wake: string; sleep: string; areas: AreaId[]; goals: { title: string; horizon: Horizon }[]; profile?: Profile }): Promise<void> {
  const now = Date.now()
  const answers = keepAreas(input.profile?.areaAnswers, input.areas)
  const easy = new Set(easyAreas(answers))
  const firsts = input.areas.slice(0, firstTasksFor(input.profile ?? {}, FIRST_TASKS_MAX)).map((a) => firstTaskFor(a, preferredTemplates(a, answers))).filter((t) => !!t)
  await db.tasks.bulkAdd(firsts.map((t, i) => {
    const level = easy.has(t.area) ? ('easy' as const) : ('normal' as const)
    return { id: newId(), title: level === 'easy' ? t.easy : t.normal, desc: '', moment: t.moment, days: [...ALL_DAYS], origin: 'mentax' as const, area: t.area, templateId: t.id, level, note: areaNote(t.area), createdAt: now + i, updatedAt: now + i }
  }))
  for (const goal of input.goals) await saveObjective({ title: goal.title, horizon: goal.horizon, kind: 'date' })
  const profile = input.profile ?? {}
  await saveMe({ ...profile, areaAnswers: answers, ...(profile.about?.trim() ? { about: profile.about.trim().slice(0, 600) } : {}), name: input.name, age: input.age, wake: input.wake, sleep: input.sleep, areas: input.areas, ...(profile.support ? { directness: DIRECTNESS_FOR[profile.support] } : {}) })
}

// ── El plan del día ─────────────────────────────────────

/** Lo que cuenta sin ser una tarea: la reflexión de la noche (se marca sola al escribirla) y lo de Axthletics y Finax. Los deberes y exámenes no cuentan. */
async function extraOf(date: DayKey): Promise<{ total: number; done: number; links: Links | undefined }> {
  const [night, links] = await Promise.all([db.nights.get(date), db.settings.get('links')])
  const value = links?.value as Links | undefined
  return { ...extraFor(date, !!night?.text.trim(), value), links: value }
}

// ── Estudios ────────────────────────────────────────────

export async function getStudy(): Promise<StudyState> {
  return ((await db.settings.get('study'))?.value as StudyState | undefined) ?? EMPTY_STUDY
}

async function changeStudy(change: (s: StudyState) => StudyState, date: DayKey = dayKey()): Promise<void> {
  await db.settings.put({ key: 'study', value: change(await getStudy()) })
  await refreshDay(date)
}

/** Apunta deberes, un examen o un trabajo (y cuenta como respondida la pregunta de hoy). */
export async function addStudyItem(item: Omit<StudyItem, 'id' | 'createdAt'>, today: DayKey = dayKey()): Promise<void> {
  await changeStudy((s) => ({ ...s, askedOn: today, items: [...s.items, { ...item, id: newId(), createdAt: Date.now() }] }), today)
  await dropGeneralStudy(today)
}

/** Con algo concreto de clase para hoy, sobra la propuesta de «estudiar» en general que siga sin hacer y sin tocar. */
async function dropGeneralStudy(today: DayKey): Promise<void> {
  if (!(await factsFor(today)).studying) return
  const general = new Set(TEMPLATES.filter((t) => t.study === 'general').map((t) => t.id))
  const spare = (await db.tasks.where('once').equals(today).toArray()).filter((t) => t.origin === 'mentax' && general.has(t.templateId ?? '') && t.updatedAt === t.createdAt)
  for (const task of spare) if (!(await db.completions.get(completionId(task.id, today)))) await db.tasks.delete(task.id)
  if (spare.length) await refreshDay(today)
}

export async function updateStudyItem(id: string, patch: Partial<Omit<StudyItem, 'id' | 'createdAt'>>): Promise<void> {
  await changeStudy((s) => ({ ...s, items: s.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) }))
}

export async function deleteStudyItem(id: string): Promise<void> {
  await changeStudy((s) => ({ ...s, items: s.items.filter((i) => i.id !== id) }))
}

/** Deberes: hechos o no. Examen: has repasado hoy o no. */
export async function toggleStudyItem(id: string, date: DayKey): Promise<void> {
  await changeStudy((s) => toggleStudy(s, id, date), date)
}

/** Responde a la pregunta de los deberes sin apuntar nada («no tengo» o «hoy no tengo clase»). */
export async function answerStudyAsk(date: DayKey = dayKey()): Promise<void> {
  const s = await getStudy()
  await db.settings.put({ key: 'study', value: { ...s, askedOn: date } })
}

/** Tus asignaturas, con su color. */
export async function addStudySubject(name: string, color?: string): Promise<void> {
  await changeStudy((s) => addSubject(s, name, color))
}

export async function editStudySubject(name: string, next: StudySubject): Promise<void> {
  await changeStudy((s) => editSubject(s, name, next))
  // «Tu ritmo» sigue a la asignatura con su nombre nuevo.
  const same = name.trim().toLowerCase()
  const group = next.name.trim().slice(0, 40)
  if (group) await db.boxes.filter((b) => b.source === 'study' && b.group?.trim().toLowerCase() === same).modify({ group })
}

export async function removeStudySubject(name: string): Promise<void> {
  await changeStudy((s) => removeSubject(s, name))
}

export async function setStudyRegion(region: StudyRegion): Promise<void> {
  const s = await getStudy()
  await db.settings.put({ key: 'study', value: { ...s, region } })
}

export async function setStudyAsk(on: boolean): Promise<void> {
  const s = await getStudy()
  await db.settings.put({ key: 'study', value: { ...s, noAsk: !on } })
}

/** La hora a la que pregunta por los deberes, «HH:MM». */
export async function setStudyAskTime(time: string): Promise<void> {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return
  const s = await getStudy()
  await db.settings.put({ key: 'study', value: { ...s, askTime: time } })
}

/** Recalcula y guarda cómo va el día (para el % de días pasados y la racha). */
export async function refreshDay(date: DayKey): Promise<void> {
  await db.transaction('rw', [db.tasks, db.completions, db.days, db.nights, db.settings], async () => {
    const [tasks, completions, extra, log] = await Promise.all([db.tasks.toArray(), db.completions.where('date').equals(date).toArray(), extraOf(date), db.days.get(date)])
    const { done, total } = dayProgress(withoutCovered(tasks, extra.links, date), completions, date, extra)
    await db.days.put({ date, done, total, proposed: log?.proposed ?? false, updatedAt: Date.now() })
  })
}

/** Lo que Mentax ha propuesto antes y si se hizo (para adaptarse y no repetirse). */
async function proposalHistory(): Promise<ProposalHistory[]> {
  const [proposals, completions] = await Promise.all([db.tasks.where('origin').anyOf('mentax', 'goal').toArray(), db.completions.toArray()])
  const done = new Set(completions.map((c) => c.id))
  return proposals.filter((t) => t.once).map((t) => ({ date: t.once!, templateId: t.templateId, area: t.area, objectiveId: t.objectiveId, done: done.has(completionId(t.id, t.once!)), ...(t.ai ? { ai: true } : {}) }))
}

const PUSHUPS_KEY = 'pushups'

/** Activa el reto de las flexiones en esta cuenta. Queda guardado: así sale también sin conexión. */
export async function enablePushups(): Promise<void> {
  if (!(await getSetting<boolean>(PUSHUPS_KEY))) await putSetting(PUSHUPS_KEY, true)
}

/** Las flexiones de hoy, y las de ayer si no se abrió Mentax, para poder marcarlas desde «Ayer». */
async function addPushups(date: DayKey): Promise<void> {
  for (const day of [addDays(date, -1), date]) {
    const task = pushupsTask(day)
    if (task && !(await db.tasks.get(task.id))) await db.tasks.put(task)
  }
}

// ── Lo que Mentax sabe de hoy y lo que no quieres ───────

const REJECTED_KEY = 'planFeedback'

export async function getRejections(): Promise<Rejection[]> {
  return sanitizeRejections(await getSetting(REJECTED_KEY))
}

/** Vuelve a dejar que Mentax lo proponga (desde «Tú»). */
export async function forgiveRejection(id: string): Promise<void> {
  await putSetting(REJECTED_KEY, forgive(await getRejections(), id))
}

/** Los hechos de un día (lib/plan/day-facts.ts). La hora solo cuenta si es hoy. */
export async function factsFor(date: DayKey, now: Date = new Date()): Promise<DayFacts> {
  const [me, tasks, links, study, busy, boxes, nights] = await Promise.all([getMe(), db.tasks.toArray(), getSetting<Links>('links'), getStudy(), getSetting(BUSY_KEY), db.boxes.toArray(), db.nights.where('date').between(addDays(date, -7), date, true, false).toArray()])
  return dayFacts({ date, now: dayKey(now) === date ? nowMinutes(now) : null, me: me ?? {}, tasks, links, study, busy: sanitizeBusy(busy), boxes, nights })
}

/** Lo que se ve con sus días, calculado sin IA (lib/plan/patterns.ts). */
export async function patternsFor(today: DayKey): Promise<PatternReport> {
  const [tasks, completions, logs, nights, screen] = await Promise.all([db.tasks.toArray(), db.completions.toArray(), db.days.toArray(), db.nights.toArray(), getSetting<ScreenState>('screen')])
  return findPatterns({ today, tasks, completions, logs, nights, phone: screen?.logs })
}

/** Todo lo que hace falta para proponer un día. */
async function proposeInput(me: Me, date: DayKey, now: Date): Promise<ProposeInput> {
  const [objectives, history, facts, rejected, reviews, tasks, pushups] = await Promise.all([db.objectives.toArray(), proposalHistory(), factsFor(date, now), getRejections(), db.reviews.toArray(), db.tasks.toArray(), getSetting<boolean>(PUSHUPS_KEY)])
  const { lifts, moment } = await patternsFor(date)
  const fixed = tasks.filter((t) => !t.once && t.templateId).map((t) => t.templateId!)
  return {
    date,
    areas: me.areas,
    objectives,
    history,
    exclude: pushups ? [...fixed, PUSHUPS_COVERS] : fixed,
    maxAreas: areaProposalsFor(me),
    prefer: preferredByArea(me.areaAnswers),
    startEasy: easyAreas(me.areaAnswers),
    facts,
    rejected,
    weekGoals: currentWeekGoals(date, reviews).filter((g) => !g.done).map((g) => g.text),
    lifts,
    goodMoment: moment,
  }
}

const taskFrom = (d: ProposalDraft, date: DayKey, at: number): Task => ({ id: newId(), title: d.title, desc: '', moment: d.moment, days: [...ALL_DAYS].map(() => false), once: date, origin: d.origin, templateId: d.templateId, level: d.level, note: d.note, ...(d.area ? { area: d.area } : {}), ...(d.objectiveId ? { objectiveId: d.objectiveId } : {}), createdAt: at, updatedAt: at })

/** «Hoy no» o «No me la propongas más»: la quita y se acuerda. */
export async function rejectProposal(id: string, kind: Rejection['kind'], today: DayKey): Promise<void> {
  const task = await db.tasks.get(id)
  if (!task || task.origin === 'mine') return
  const template = !task.ai && task.templateId && task.templateId !== WEEK_TEMPLATE ? { templateId: task.templateId } : {}
  const next: Rejection = { id: newId(), title: task.title, kind, date: today, ...template, ...(task.area ? { area: task.area } : {}), ...(task.objectiveId ? { objectiveId: task.objectiveId } : {}) }
  await db.transaction('rw', db.settings, async () => {
    await putSetting(REJECTED_KEY, addRejection(await getRejections(), next))
  })
  await deleteTask(id, today)
}

/** «Dame otra»: quita esta por hoy y pone otra que también tenga sentido. Devuelve su nombre, o null si no queda ninguna. */
export async function swapProposal(id: string, today: DayKey, now: Date = new Date()): Promise<string | null> {
  const [task, me] = await Promise.all([db.tasks.get(id), getMe()])
  if (!task || !me || task.origin === 'mine') return null
  await rejectProposal(id, 'today', today)
  const input = await proposeInput(me, today, now)
  const others = (await db.tasks.where('once').equals(today).toArray()).filter((t) => t.origin !== 'mine')
  // Las áreas que hoy ya tienen una, al final; la misma que ha rechazado, la última.
  const taken = new Set(others.map((t) => t.area))
  const fresh = me.areas.filter((a) => a !== task.area && !taken.has(a))
  const rest = me.areas.filter((a) => a !== task.area && taken.has(a))
  for (const area of [...fresh, ...rest, ...(task.area ? [task.area] : [])]) {
    const [draft] = proposeDay({ ...input, areas: [area], objectives: [], weekGoals: [], maxAreas: 1, exclude: [...(input.exclude ?? []), ...others.map((t) => t.templateId ?? '')] })
    if (!draft || others.some((t) => sameIdea(t.title, draft.title)) || sameIdea(draft.title, task.title)) continue
    await db.tasks.add(taskFrom(draft, today, Date.now()))
    await refreshDay(today)
    return draft.title
  }
  return null
}

/**
 * Prepara el día: la primera vez que se abre, Mentax propone sus tareas (según las áreas y los objetivos).
 * Si la persona borra alguna, no vuelve a salir ese día.
 */
export async function prepareDay(date: DayKey, clock: Date = new Date()): Promise<void> {
  if (await getSetting<boolean>(PUSHUPS_KEY)) await addPushups(date)
  const log = await db.days.get(date)
  if (!log?.proposed) {
    const me = await getMe()
    if (me) {
      const drafts = proposeDay(await proposeInput(me, date, clock))
      const now = Date.now()
      await db.transaction('rw', db.tasks, db.days, async () => {
        const again = await db.days.get(date)
        if (again?.proposed) return
        await db.tasks.bulkAdd(drafts.map((d, i) => taskFrom(d, date, now + i)))
        await db.days.put({ date, done: again?.done ?? 0, total: again?.total ?? 0, proposed: true, updatedAt: now })
      })
    }
  }
  await refreshDay(date)
}

/** Pone los nombres que ha afinado la IA a las propuestas de hoy que siguen sin hacer y sin tocar. */
export async function applyPlanTitles(date: DayKey, titles: readonly { id: string; titulo: string; nota?: string }[]): Promise<void> {
  await db.transaction('rw', db.tasks, db.completions, async () => {
    for (const { id, titulo, nota } of titles) {
      const task = await db.tasks.get(id)
      if (!task || task.once !== date || task.origin === 'mine' || task.updatedAt !== task.createdAt) continue
      if (await db.completions.get(completionId(id, date))) continue
      await db.tasks.update(id, { title: titulo, ...(titulo !== task.title ? { ai: true } : {}), ...(nota ? { note: nota } : {}) })
    }
  })
}

export interface TaskDraft {
  title: string
  desc: string
  moment: Moment
  days: boolean[]
  /** «Solo hoy»: el día. */
  once?: DayKey
}

/** Crea una tarea tuya o, con `id`, cambia una que ya existe. Devuelve su id. */
export async function saveTask(draft: TaskDraft, today: DayKey, id?: string): Promise<string> {
  const now = Date.now()
  const title = draft.title.trim()
  if (!title) throw new Error('La tarea necesita un nombre')
  if (!draft.once && !draft.days.some(Boolean)) throw new Error('Elige al menos un día')
  const existing = id ? await db.tasks.get(id) : undefined
  const repeats = !draft.once
  const task: Task = {
    ...(existing ?? { id: newId(), origin: 'mine' as const, createdAt: now }),
    title,
    desc: draft.desc.trim(),
    moment: draft.moment,
    days: draft.days.length === 7 ? draft.days.map(Boolean) : [...ALL_DAYS],
    updatedAt: now,
  }
  if (draft.once) task.once = draft.once
  else delete task.once
  // Una propuesta de Mentax que la persona hace suya (la repite) pasa a ser suya.
  if (existing && existing.origin !== 'mine' && repeats) task.origin = 'mine'
  await db.tasks.put(task)
  await refreshDay(today)
  return task.id
}

export async function deleteTask(id: string, today: DayKey): Promise<void> {
  await db.transaction('rw', db.tasks, db.completions, async () => {
    await db.tasks.delete(id)
    await db.completions.where('taskId').equals(id).delete()
  })
  await refreshDay(today)
}

/** Marca o desmarca una tarea en un día. Devuelve si queda hecha. */
export async function toggleDone(taskId: string, date: DayKey): Promise<boolean> {
  const id = completionId(taskId, date)
  const existing = await db.completions.get(id)
  if (existing) await db.completions.delete(id)
  else await db.completions.put({ id, taskId, date, at: Date.now() })
  await refreshDay(date)
  return !existing
}

// ── La reflexión de la noche ────────────────────────────

/**
 * Guarda la entrada actual de la página del día. Con `newEntry`, la que había pasa a «entradas anteriores»
 * (con su respuesta y su conversación) y esta empieza de cero: journaling, se puede escribir más de una vez.
 */
export async function saveNightText(date: DayKey, text: string, minutes: NightMinutes, options: { prompt?: string | null; guide?: readonly string[]; newEntry?: boolean; private?: boolean } = {}): Promise<void> {
  const now = Date.now()
  await db.transaction('rw', db.nights, async () => {
    const existing = await db.nights.get(date)
    const clean = text.trim()
    const prompt = options.prompt?.trim() || null
    const archive = !!options.newEntry && !!existing?.text.trim()
    const entries = archive && existing
      ? [...(existing.entries ?? []), { id: `e${existing.updatedAt}`, prompt: existing.prompt ?? null, ...(existing.guide ? { guide: existing.guide } : {}), ...(existing.private ? { private: true } : {}), text: existing.text, minutes: existing.minutes, ...(existing.reply ? { reply: existing.reply } : {}), chat: existing.chat, createdAt: existing.updatedAt }]
      : existing?.entries
    const changed = archive || existing?.text !== clean || (existing?.prompt ?? null) !== prompt
    await db.nights.put({
      date,
      text: clean,
      minutes,
      ...(existing?.mood ? { mood: existing.mood } : {}),
      ...(existing?.feelings ? { feelings: existing.feelings } : {}),
      ...(prompt ? { prompt } : {}),
      ...(options.guide?.length ? { guide: [...options.guide] } : {}),
      ...(options.private ? { private: true } : {}),
      // Si cambia lo escrito, lo que contestó Mentax ya no corresponde.
      ...(existing && !changed && existing.reply ? { reply: existing.reply } : {}),
      chat: existing && !changed ? existing.chat : [],
      ...(entries?.length ? { entries } : {}),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    })
  })
  await refreshDay(date)
}

/** Cómo ha ido el día, con sus palabras. Se guarda al tocarlo, aunque ese día no escriba nada. */
export async function saveNightMood(date: DayKey, mood: Mood | null, feelings: readonly string[] = []): Promise<void> {
  const now = Date.now()
  await db.transaction('rw', db.nights, async () => {
    const { mood: _mood, feelings: _feelings, ...rest } = (await db.nights.get(date)) ?? ({ date, text: '', minutes: 0, chat: [], createdAt: now, updatedAt: now } satisfies Night)
    await db.nights.put({ ...rest, ...(mood ? { mood } : {}), ...(mood && feelings.length ? { feelings: [...feelings] } : {}), updatedAt: now })
  })
}

/** Lo que era «solo para mí» pasa a poder leerlo Mentax. Solo si la persona lo pide. */
export async function shareNight(date: DayKey): Promise<void> {
  await db.nights.update(date, { private: undefined, updatedAt: Date.now() })
}

export async function saveNightReply(date: DayKey, reply: NightReply): Promise<void> {
  await db.nights.update(date, { reply, chat: [], updatedAt: Date.now() })
}

export async function addNightChat(date: DayKey, line: Omit<ChatLine, 'at'>): Promise<void> {
  await db.transaction('rw', db.nights, async () => {
    const night = await db.nights.get(date)
    if (night) await db.nights.update(date, { chat: [...night.chat, { ...line, text: line.text.trim(), at: Date.now() }], updatedAt: Date.now() })
  })
}

// ── Objetivos ───────────────────────────────────────────

export type ObjectiveDraft = Pick<Objective, 'title' | 'horizon' | 'kind' | 'due' | 'target'>

export async function saveObjective(draft: ObjectiveDraft, id?: string): Promise<string> {
  const now = Date.now()
  const title = draft.title.trim()
  if (!title) throw new Error('El objetivo necesita un nombre')
  const existing = id ? await db.objectives.get(id) : undefined
  const objective: Objective = {
    id: existing?.id ?? newId(),
    title,
    horizon: draft.horizon,
    kind: draft.kind,
    status: existing?.status ?? 'active',
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    ...(draft.due ? { due: draft.due } : {}),
    ...(draft.kind === 'count' ? { target: Math.max(1, Math.round(draft.target ?? 1)), current: existing?.current ?? 0 } : {}),
    ...(existing?.doneAt ? { doneAt: existing.doneAt } : {}),
    ...(existing?.checkedAt ? { checkedAt: existing.checkedAt } : {}),
  }
  await db.objectives.put(objective)
  return objective.id
}

/** Suma (o resta) en un objetivo con cifra; al llegar a la meta queda conseguido. */
export async function stepObjective(id: string, delta: number): Promise<void> {
  const o = await db.objectives.get(id)
  if (!o || o.kind !== 'count') return
  const target = o.target ?? 1
  const current = Math.max(0, Math.min(target, (o.current ?? 0) + delta))
  const reached = current >= target
  await db.objectives.update(id, { current, updatedAt: Date.now(), status: reached ? 'done' : 'active', doneAt: reached ? (o.doneAt ?? Date.now()) : undefined })
}

export async function setObjectiveDone(id: string, done: boolean): Promise<void> {
  await db.objectives.update(id, { status: done ? 'done' : 'active', doneAt: done ? Date.now() : undefined, updatedAt: Date.now() })
}

/** «¿Has completado esta misión?»: contestado (sí o todavía no). Se vuelve a preguntar pasado su plazo. */
export async function checkObjective(id: string, outcome: { done: true } | { done: false } | { current: number }): Promise<'done' | 'active'> {
  const o = await db.objectives.get(id)
  if (!o) return 'active'
  const now = Date.now()
  if ('current' in outcome) {
    const target = o.target ?? 1
    const current = Math.max(0, Math.min(target, Math.round(outcome.current)))
    const reached = current >= target
    await db.objectives.update(id, { current, checkedAt: now, updatedAt: now, status: reached ? 'done' : 'active', doneAt: reached ? (o.doneAt ?? now) : undefined })
    return reached ? 'done' : 'active'
  }
  await db.objectives.update(id, { checkedAt: now, updatedAt: now, ...(outcome.done ? { status: 'done', doneAt: now } : {}) })
  return outcome.done ? 'done' : 'active'
}

export async function deleteObjective(id: string): Promise<void> {
  await db.objectives.delete(id)
}

// ── Repaso del domingo ──────────────────────────────────

export async function saveReview(review: Omit<WeekReview, 'createdAt' | 'updatedAt'>): Promise<void> {
  const existing = await db.reviews.get(review.weekStart)
  const now = Date.now()
  await db.reviews.put({ ...review, createdAt: existing?.createdAt ?? now, updatedAt: now })
}

/** Marca o desmarca un objetivo de la semana (los del compromiso del domingo). */
export async function toggleWeekGoal(weekStart: DayKey, goalId: string): Promise<void> {
  await db.transaction('rw', db.reviews, async () => {
    const r = await db.reviews.get(weekStart)
    if (!r) return
    await db.reviews.update(weekStart, { nextGoals: r.nextGoals.map((g) => (g.id === goalId ? { ...g, done: !g.done } : g)), updatedAt: Date.now() })
  })
}

/** Guarda lo que dijo Mentax de un objetivo de la semana (`weekStart`: la semana del repaso en que se eligió). */
export async function saveWeekGoalCheck(weekStart: DayKey, goalId: string, check: GoalCheck): Promise<void> {
  await db.transaction('rw', db.reviews, async () => {
    const r = await db.reviews.get(weekStart)
    if (!r) return
    await db.reviews.update(weekStart, { nextGoals: r.nextGoals.map((g) => (g.id === goalId ? { ...g, check } : g)), updatedAt: Date.now() })
  })
}

// ── La galleta de la suerte ─────────────────────────────

export async function saveCookie(cookie: Cookie): Promise<void> {
  await db.cookies.put(cookie)
}

export async function openCookie(date: DayKey): Promise<void> {
  await db.cookies.update(date, { openedAt: Date.now() })
}

// ── «Tú» ────────────────────────────────────────────────

export async function saveInsights(insights: Insights): Promise<void> {
  await putSetting('insights', insights)
}

// ── Cajas de tiempo ─────────────────────────────────────

/** La caja en marcha, solo en este dispositivo (no viaja a la nube ni en las copias). */
export const ACTIVE_BOX_KEY = 'activeBox'
export const DAY_PLAN_KEY = 'dayPlan'
export const BUSY_KEY = 'busy'

const activeBox = async (): Promise<ActiveBox | null> => sanitizeActiveBox((await db.settings.get(ACTIVE_BOX_KEY))?.value)

/** Empieza una caja. Solo hay una a la vez: si ya hay otra en marcha, no hace nada y devuelve false. */
export async function startBox(target: BoxTarget, choice: { minutes: number; mode: BoxMode; goal: string }, date: DayKey = dayKey()): Promise<boolean> {
  return db.transaction('rw', db.settings, async () => {
    if (await activeBox()) return false
    const now = Date.now()
    const box: ActiveBox = { ...target, id: newId(), date, goal: choice.goal.trim().slice(0, 120), minutes: choice.minutes, mode: choice.mode, extra: 0, startedAt: now, runningSince: now, elapsed: 0 }
    await db.settings.put({ key: ACTIVE_BOX_KEY, value: box })
    return true
  })
}

async function changeActiveBox(change: (box: ActiveBox, now: number) => ActiveBox): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    const box = await activeBox()
    if (box) await db.settings.put({ key: ACTIVE_BOX_KEY, value: change(box, Date.now()) })
  })
}

export const pauseBox = () => changeActiveBox(pause)
export const resumeBox = () => changeActiveBox(resume)
export const extendBox = () => changeActiveBox((box, now) => extend(box, now))

/** «No contar esta caja»: se quita sin guardar nada. */
export async function discardBox(): Promise<void> {
  await db.settings.delete(ACTIVE_BOX_KEY)
}

/**
 * Guarda la caja terminada y quita la que estaba en marcha. Con «Hecho» se marca la tarea o los deberes; un repaso
 * cuenta como repasado si le has dedicado al menos la mitad. Un doble toque no la guarda dos veces.
 */
export async function finishBox(box: TimeBox): Promise<void> {
  const saved = await db.transaction('rw', [db.settings, db.boxes, db.tasks, db.completions], async () => {
    if ((await activeBox())?.id !== box.id) return false
    await db.boxes.put(box)
    await db.settings.delete(ACTIVE_BOX_KEY)
    if (box.source === 'task') {
      const id = completionId(box.refId, box.date)
      if (box.result === 'done' && (await db.tasks.get(box.refId)) && !(await db.completions.get(id))) await db.completions.put({ id, taskId: box.refId, date: box.date, at: box.endedAt })
      return true
    }
    const study = await getStudy()
    const items = study.items.map((i) => {
      if (i.id !== box.refId) return i
      if (i.kind === 'exam') return boxCounts(box) && !i.studied?.includes(box.date) ? { ...i, studied: [...(i.studied ?? []), box.date] } : i
      return box.result === 'done' && !i.doneOn ? { ...i, doneOn: box.date } : i
    })
    await db.settings.put({ key: 'study', value: { ...study, items } })
    return true
  })
  if (saved) await refreshDay(box.date)
}

/** El repaso de un examen repartido en cajas (sin nada, se quita el reparto). */
export async function setExamBoxes(id: string, boxes: StudyItem['boxes'] | null): Promise<void> {
  await updateStudyItem(id, { boxes: boxes ?? undefined })
}

/** Cambia el plan de ese día: uno, el del día (el de ayer no cuenta). Con null, se quita. */
async function changeDayPlan(date: DayKey, change: (plan: DayPlan | null) => DayPlan | null): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    const saved = sanitizePlan((await db.settings.get(DAY_PLAN_KEY))?.value)
    const next = change(saved?.date === date ? saved : null)
    if (next) await db.settings.put({ key: DAY_PLAN_KEY, value: next })
    else await db.settings.delete(DAY_PLAN_KEY)
  })
}

export const saveDayPlan = (plan: DayPlan) => changeDayPlan(plan.date, () => plan)
/** Pone tareas o deberes a su hora, o les cambia la hora si ya la tenían. */
export const placeInPlan = (items: readonly PlanItem[], date: DayKey, until: number) => changeDayPlan(date, (plan) => withItems(plan, items, date, until))
export const removeFromPlan = (id: string, date: DayKey) => changeDayPlan(date, (plan) => withoutItem(plan, id))

async function changeBusy(change: (slots: BusySlot[]) => BusySlot[]): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    await db.settings.put({ key: BUSY_KEY, value: change(sanitizeBusy((await db.settings.get(BUSY_KEY))?.value)) })
  })
}

/** Algo a una hora, de un solo día o que se repite. Devuelve su id. */
export async function addBusy(slot: Omit<BusySlot, 'id'>, today: DayKey = dayKey()): Promise<string> {
  const id = newId()
  await changeBusy((list) => addSlot(list, { ...slot, id }, today))
  return id
}

/** Lo cambia. De lo que se repite, `day` solo toca ese día: devuelve el id de lo que queda ese día. */
export async function updateBusy(id: string, patch: Partial<Omit<BusySlot, 'id'>>, date: DayKey, scope: SlotScope): Promise<string> {
  const copyId = newId()
  let result = id
  await changeBusy((list) => {
    const next = changeSlot(list, id, patch, date, scope, copyId)
    if (next.some((s) => s.id === copyId)) result = copyId
    return next
  })
  return result
}

export const removeBusy = (id: string, date: DayKey, scope: SlotScope) => changeBusy((list) => dropSlot(list, id, date, scope))

// ── Todo ────────────────────────────────────────────────

export async function clearAll(): Promise<void> {
  await Promise.all(db.tables.map((t) => t.clear()))
}
