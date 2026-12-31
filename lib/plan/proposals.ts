/**
 * Las tareas que propone Mentax cada día, según lo que la persona quiere mejorar y sus objetivos.
 *
 * - Primero descarta lo que hoy no pega (lib/plan/day-facts.ts): deporte si ya entrena, cosas de clase sin clase, algo
 *   que ya tiene en su rutina, un momento del día que ya ha pasado o lo que ha dicho que no quiere.
 * - De lo que queda, elige lo que hace más que no sale, lo que suele hacer y lo que hoy viene a cuento.
 * - Si un área lleva dos propuestas sin hacer, la siguiente es la versión fácil. En un día cargado, menos y más cortas.
 * - Si no hay nada que tenga sentido en un área, no propone nada: mejor una menos que una de relleno.
 *
 * Función pura y determinista (la misma entrada da el mismo plan), para que se pueda probar.
 */
import { AREA_LABEL, type AreaId, type DayKey, type Moment, type Objective } from '../model'
import type { DayFacts } from './day-facts'
import { daysBetween, isResting, sameIdea, type Rejection } from './feedback'
import { paceOf, timeLeft } from './review'
import { weekdayIndex } from './schedule'

export interface Template {
  id: string
  area: AreaId
  moment: Moment
  normal: string
  easy: string
  /** Da algo por hecho (que fumas, que tienes pareja…): solo sale si lo elegiste en las preguntas de su área. */
  chosenOnly?: true
  /** Es ejercicio: el día que ya entrena, no sale. */
  sport?: true
  /** `class`: solo los días de clase. `general`: solo si no tiene ya algo concreto que estudiar. `day`: días de clase o de trabajo. */
  study?: 'class' | 'general' | 'day'
  /** Es para el momento de levantarse: como tarea fija sí, pero propuesta con el día empezado llega tarde. */
  waking?: true
  /** Prepara el día siguiente: solo si mañana hay clase o trabajo. */
  eve?: true
  /** Días que descansa después de salir (por defecto, no repite al día siguiente). */
  every?: number
}

/** El banco de tareas por área: versión normal y versión fácil. */
export const TEMPLATES: readonly Template[] = [
  { id: 'health-water', area: 'health', moment: 'morning', normal: 'Un vaso de agua al despertar', easy: 'Un vaso de agua al despertar', waking: true },
  { id: 'health-fruit', area: 'health', moment: 'afternoon', normal: 'Comer una pieza de fruta', easy: 'Comer una pieza de fruta' },
  { id: 'health-walk', area: 'health', moment: 'afternoon', normal: 'Caminar 20 minutos', easy: 'Caminar 10 minutos', sport: true },
  { id: 'health-veg', area: 'health', moment: 'night', normal: 'Verdura en la cena', easy: 'Algo de verdura en la cena' },
  { id: 'health-sun', area: 'health', moment: 'morning', normal: 'Salir 10 minutos a que te dé la luz', easy: 'Abrir la ventana y respirar un minuto' },
  { id: 'sport-stretch', area: 'sport', moment: 'afternoon', normal: '10 minutos de estiramientos', easy: '3 minutos de estiramientos' },
  { id: 'sport-pushups', area: 'sport', moment: 'afternoon', normal: '3 series de flexiones', easy: '1 serie de flexiones', sport: true },
  { id: 'sport-walk', area: 'sport', moment: 'afternoon', normal: '30 minutos de ejercicio', easy: '10 minutos de ejercicio', sport: true },
  { id: 'sport-stairs', area: 'sport', moment: 'afternoon', normal: 'Subir por las escaleras hoy', easy: 'Subir un tramo de escaleras', sport: true },
  { id: 'sport-core', area: 'sport', moment: 'night', normal: '5 minutos de abdominales', easy: '1 minuto de plancha', sport: true },
  { id: 'sleep-screens', area: 'sleep', moment: 'night', normal: 'Pantallas fuera media hora antes de dormir', easy: 'Pantallas fuera 10 minutos antes de dormir' },
  { id: 'sleep-time', area: 'sleep', moment: 'night', normal: 'Acostarte a tu hora', easy: 'Acostarte 15 minutos antes que ayer' },
  { id: 'sleep-coffee', area: 'sleep', moment: 'afternoon', normal: 'Nada de cafeína después de comer', easy: 'Nada de cafeína después de las 18:00', chosenOnly: true },
  { id: 'sleep-read', area: 'sleep', moment: 'night', normal: 'Leer 15 minutos en la cama', easy: 'Leer 5 minutos en la cama' },
  { id: 'sleep-list', area: 'sleep', moment: 'night', normal: 'Apuntar lo de mañana antes de acostarte', easy: 'Apuntar una cosa de mañana y soltarla', every: 3 },
  { id: 'study-focus', area: 'study', moment: 'afternoon', normal: '25 minutos de estudio sin móvil', easy: '10 minutos de estudio sin móvil', study: 'general' },
  { id: 'study-plan', area: 'study', moment: 'morning', normal: 'Escribir las 3 cosas importantes de hoy', easy: 'Escribir la cosa más importante de hoy', study: 'day' },
  { id: 'study-review', area: 'study', moment: 'night', normal: 'Explicarte sin mirar lo que has dado hoy', easy: 'Escribir 3 cosas que recuerdes de clase', study: 'class' },
  { id: 'study-desk', area: 'study', moment: 'afternoon', normal: 'Dejar la mesa lista para mañana', easy: 'Quitar tres cosas de la mesa', eve: true, every: 3 },
  { id: 'home-bed', area: 'home', moment: 'morning', normal: 'Hacer la cama', easy: 'Estirar las sábanas' },
  { id: 'home-room', area: 'home', moment: 'afternoon', normal: 'Recoger el cuarto 10 minutos', easy: 'Recoger el cuarto 3 minutos' },
  { id: 'home-dishes', area: 'home', moment: 'night', normal: 'Dejar la cocina recogida', easy: 'Llevar tus platos a la cocina' },
  { id: 'home-clothes', area: 'home', moment: 'night', normal: 'Preparar la ropa de mañana', easy: 'Dejar la ropa en su sitio', eve: true, every: 3 },
  { id: 'people-text', area: 'people', moment: 'afternoon', normal: 'Escribir a alguien que te importa', easy: 'Mandar un mensaje a un amigo', every: 4 },
  { id: 'people-call', area: 'people', moment: 'afternoon', normal: 'Llamar a alguien de tu familia', easy: 'Preguntar a alguien de casa qué tal su día', every: 5 },
  { id: 'people-thanks', area: 'people', moment: 'night', normal: 'Dar las gracias a alguien por algo concreto', easy: 'Pensar en alguien que te ha ayudado', every: 5 },
  { id: 'people-plan', area: 'people', moment: 'afternoon', normal: 'Proponer un plan a un amigo', easy: 'Contestar los mensajes pendientes', every: 7 },
  { id: 'money-expenses', area: 'money', moment: 'night', normal: 'Apuntar los gastos de hoy', easy: 'Mirar cuánto has gastado hoy' },
  { id: 'money-nospend', area: 'money', moment: 'morning', normal: 'Hoy, nada de gastos caprichosos', easy: 'Pensártelo una vez antes de comprar algo' },
  { id: 'money-save', area: 'money', moment: 'afternoon', normal: 'Apartar algo para ahorrar', easy: 'Mirar cuánto llevas ahorrado', every: 14 },
  { id: 'mind-breathe', area: 'mind', moment: 'night', normal: '5 minutos para respirar tranquilo', easy: '1 minuto respirando despacio' },
  { id: 'mind-good', area: 'mind', moment: 'night', normal: 'Pensar en algo que hoy salió bien', easy: 'Pensar en algo que hoy salió bien' },
  { id: 'mind-walk', area: 'mind', moment: 'afternoon', normal: 'Un paseo sin auriculares', easy: '5 minutos sin hacer nada, solo estar' },
  { id: 'mind-write', area: 'mind', moment: 'afternoon', normal: 'Escribir lo que te preocupa y dejarlo ahí', easy: 'Decir en voz alta lo que te preocupa', every: 4 },
  { id: 'habits-social', area: 'habits', moment: 'afternoon', normal: 'Una hora sin redes por la tarde', easy: '20 minutos sin redes por la tarde' },
  { id: 'habits-bed', area: 'habits', moment: 'night', normal: 'Móvil fuera de la cama', easy: 'Móvil boca abajo en la mesilla' },
  { id: 'habits-morning', area: 'habits', moment: 'morning', normal: 'Nada de móvil la primera media hora', easy: 'Nada de móvil los primeros 10 minutos', waking: true },
  { id: 'habits-notif', area: 'habits', moment: 'afternoon', normal: 'Silenciar las notificaciones mientras haces algo', easy: 'Silenciar un grupo que te distrae', every: 7 },
  // Las que salen según lo que contestas de cada área (lib/plan/area-questions.ts).
  { id: 'health-bottle', area: 'health', moment: 'afternoon', normal: 'Rellenar la botella de agua dos veces', easy: 'Tener una botella de agua cerca' },
  { id: 'health-junk', area: 'health', moment: 'afternoon', normal: 'Hoy, nada de bollería ni chucherías', easy: 'Cambiar un dulce por una fruta' },
  { id: 'health-breakfast', area: 'health', moment: 'morning', normal: 'Desayunar algo con fruta o proteína', easy: 'Desayunar algo antes de salir' },
  { id: 'sport-practice', area: 'sport', moment: 'afternoon', normal: 'Practicar tu deporte 30 minutos', easy: '10 minutos de tu deporte', chosenOnly: true, sport: true },
  { id: 'sleep-wake', area: 'sleep', moment: 'morning', normal: 'Levantarte a tu hora, también hoy', easy: 'Levantarte a la primera alarma', waking: true },
  { id: 'sleep-nap', area: 'sleep', moment: 'afternoon', normal: 'Si echas siesta, que sea de 20 minutos', easy: 'Siesta de menos de media hora', chosenOnly: true },
  { id: 'study-start', area: 'study', moment: 'afternoon', normal: 'Empezar por lo más difícil durante 15 minutos', easy: 'Abrir la tarea y hacer solo 5 minutos', study: 'general' },
  { id: 'study-exam', area: 'study', moment: 'afternoon', normal: 'Hacer un examen o ejercicio de práctica', easy: 'Contarte un tema sin mirar los apuntes', chosenOnly: true, study: 'general' },
  { id: 'home-help', area: 'home', moment: 'afternoon', normal: 'Ayudar en casa con una tarea', easy: 'Preguntar en casa en qué puedes ayudar' },
  { id: 'people-partner', area: 'people', moment: 'afternoon', normal: 'Tener un detalle con tu pareja', easy: 'Preguntar a tu pareja qué tal su día', chosenOnly: true, every: 4 },
  { id: 'people-new', area: 'people', moment: 'afternoon', normal: 'Hablar con alguien con quien hablas poco', easy: 'Saludar a alguien con quien no sueles hablar', every: 5 },
  { id: 'people-fix', area: 'people', moment: 'night', normal: 'Dar el primer paso para arreglar algo con alguien', easy: 'Pensar cómo arreglar algo con alguien', chosenOnly: true, every: 10 },
  { id: 'money-earn', area: 'money', moment: 'afternoon', normal: 'Dar un paso para ganar algo de dinero', easy: 'Apuntar una idea para ganar dinero', chosenOnly: true, every: 7 },
  { id: 'mind-self', area: 'mind', moment: 'night', normal: 'Escribir algo que hiciste bien hoy', easy: 'Decirte algo bueno de ti' },
  { id: 'mind-pause', area: 'mind', moment: 'afternoon', normal: 'Si algo te enfada, respirar 10 segundos antes de contestar', easy: 'Fijarte en qué te ha enfadado hoy' },
  { id: 'habits-games', area: 'habits', moment: 'afternoon', normal: 'Jugar como mucho una hora hoy', easy: 'Jugar media hora menos que ayer', chosenOnly: true },
  { id: 'habits-smoke', area: 'habits', moment: 'afternoon', normal: 'Un cigarro o vapeo menos que ayer', easy: 'Retrasar el primero del día media hora', chosenOnly: true },
  { id: 'habits-snack', area: 'habits', moment: 'afternoon', normal: 'Nada de picar entre horas hoy', easy: 'Cambiar el picoteo por fruta o agua', chosenOnly: true },
  { id: 'habits-now', area: 'habits', moment: 'morning', normal: 'Hacer ya eso que llevas días posponiendo', easy: 'Hacer 2 minutos de eso que llevas posponiendo', every: 4 },
  { id: 'habits-nails', area: 'habits', moment: 'afternoon', normal: 'Fijarte cuándo te muerdes las uñas y parar', easy: 'Tener las manos ocupadas cuando lo notes', chosenOnly: true },
]

const GOAL_WHEN = 'goal-when'
const GOAL_TEMPLATES: readonly { id: string; normal: string; easy: string; every?: number }[] = [
  { id: 'goal-20', normal: '20 minutos para «{t}»', easy: '5 minutos para «{t}»: solo empezar' },
  { id: 'goal-next', normal: 'Apuntar cuál es el siguiente paso de «{t}»', easy: 'Mirar cómo vas con «{t}»', every: 7 },
  { id: 'goal-15', normal: '15 minutos para «{t}»', easy: '5 minutos para «{t}»' },
  // Solo cuando se atasca: decidir cuándo y dónde funciona mejor que volver a pedir minutos.
  { id: GOAL_WHEN, normal: 'Decidir qué día y a qué hora harás «{t}»', easy: 'Decidir qué día y a qué hora harás «{t}»', every: 10 },
]

/** Una propuesta pasada y si se hizo. */
export interface ProposalHistory {
  date: DayKey
  templateId?: string
  area?: AreaId
  objectiveId?: string
  done: boolean
  /** El nombre lo puso la IA: cuenta para el área, no para saber si la plantilla le funciona. */
  ai?: boolean
}

export interface ProposalDraft {
  title: string
  moment: Moment
  origin: 'mentax' | 'goal'
  templateId: string
  level: 'easy' | 'normal'
  note: string
  area?: AreaId
  objectiveId?: string
}

export const MAX_AREA_PROPOSALS = 3
export const MAX_GOAL_PROPOSALS = 2
/** La propuesta que sale de lo que se comprometió el domingo. */
export const WEEK_TEMPLATE = 'week-goal'

/** Cada cuántos días se propone algo para un objetivo: uno a 3 años vista no pide 20 minutos al día. */
const GOAL_EVERY = { short: 1, medium: 2, long: 4 } as const
/** Tantas veces sin hacerla nunca: esa tarea no le sirve, y descansa un mes. */
const USELESS_AFTER = 4
const USELESS_REST = 30

/** Número estable a partir de un texto (para desempatar igual cada vez). */
function seed(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}

const AREA_NOTE: Record<AreaId, string> = {
  health: 'Para tu salud',
  sport: 'Para moverte más',
  sleep: 'Para dormir mejor',
  study: 'Para tus estudios o tu trabajo',
  home: 'Para tener tus cosas en orden',
  people: 'Para cuidar a tu gente',
  money: 'Para tu dinero',
  mind: 'Para tu cabeza',
  habits: 'Para quitarte un mal hábito',
}

/** Lo que contestaría un trabajador: «estudio» no es lo suyo. */
const forWork = (title: string) => title.replace(/\bde estudio\b/, 'de trabajo')

/** Nivel según lo último: dos propuestas seguidas sin hacer → versión fácil. */
function levelFrom(past: readonly ProposalHistory[]): { level: 'easy' | 'normal'; hard: boolean; going: boolean } {
  const last = [...past].sort((a, b) => (a.date < b.date ? 1 : -1))
  const hard = last.length >= 2 && !last[0].done && !last[1].done
  const going = last.length >= 3 && last.slice(0, 3).every((p) => p.done)
  return { level: hard ? 'easy' : 'normal', hard, going }
}

/** Qué parte hace de lo que se le propone, de 0 a 1 (sin datos, 0,5; con pocos, cerca de 0,5). */
const rateOf = (past: readonly ProposalHistory[], noes = 0) => (past.filter((p) => p.done).length + 1) / (past.length + noes + 2)

function latest(list: readonly ProposalHistory[]): DayKey | undefined {
  return list.reduce<DayKey | undefined>((max, h) => (max === undefined || h.date > max ? h.date : max), undefined)
}

/** De 0 (salió ayer) a 1 (hace `cap` días o más, o nunca). */
const freshness = (last: DayKey | undefined, date: DayKey, cap: number) => (last ? Math.min(cap, daysBetween(last, date)) / cap : 1)

/** De más a menos puntos; a igualdad, por la semilla del día. */
function ranked<T>(items: readonly T[], score: (item: T) => number, key: (item: T) => string, date: DayKey): T[] {
  return items.map((item) => ({ item, points: Math.round(score(item) * 1000), tie: seed(date + key(item)) })).sort((a, b) => b.points - a.points || a.tie - b.tie).map((x) => x.item)
}

/** ¿Pega esta tarea hoy? Lo que no pasa por aquí no se propone nunca. */
export function suits(t: Template, facts: DayFacts | undefined): boolean {
  if (!facts) return true
  if (facts.past.includes(t.moment) || (t.waking && facts.awake)) return false
  if (t.id === 'money-expenses' && facts.finax) return false
  if (t.sport && facts.training) return false
  if (t.area === 'sport' && facts.training?.linked) return false
  const works = facts.occupation === 'work'
  if (t.study === 'day' && !facts.school) return false
  if (t.study === 'class' && (works || !facts.school)) return false
  if (t.study === 'general' && ((!facts.school && !works) || facts.studying)) return false
  if (t.eve && !facts.schoolTomorrow) return false
  return !facts.already.some((title) => sameIdea(title, t.normal) || sameIdea(title, t.easy))
}

type GoalLike = Pick<Objective, 'id' | 'title' | 'status'> & Partial<Pick<Objective, 'horizon' | 'due' | 'kind' | 'target' | 'current' | 'createdAt'>>

/** Cómo va un objetivo, si es algo que merece decirse hoy: «te quedan 5 días», «vas un poco por detrás». */
export function goalPressure(o: GoalLike, date: DayKey): { text: string; urgent: boolean } | null {
  const pace = o.kind && o.createdAt !== undefined ? paceOf({ kind: o.kind, target: o.target, current: o.current, due: o.due, createdAt: o.createdAt }, date) : 'none'
  const left = o.due && o.due >= date ? daysBetween(date, o.due) : null
  if (left !== null && left <= 14) return { text: left === 0 ? 'la fecha que te pusiste es hoy' : `te ${timeLeft(o.due!, date)}`, urgent: true }
  if (pace === 'behind') return { text: `vas un poco por detrás${o.target ? ` (${o.current ?? 0} de ${o.target})` : ''}`, urgent: true }
  if (o.kind === 'count' && o.target && (o.current ?? 0) > 0) return { text: `vas ${o.current} de ${o.target}`, urgent: false }
  return null
}

export interface ProposeInput {
  date: DayKey
  areas: readonly AreaId[]
  objectives: readonly GoalLike[]
  history: readonly ProposalHistory[]
  /** Plantillas que ya están en el plan como tareas fijas (las primeras tareas de cada área). */
  exclude?: readonly string[]
  maxAreas?: number
  /** Por área, las tareas que encajan con lo que contó: salen antes que las demás. */
  prefer?: Partial<Record<AreaId, readonly string[]>>
  /** Áreas donde dijo estar empezando: mientras no haya historial, versión fácil. */
  startEasy?: readonly AreaId[]
  /** Lo que se sabe de hoy (lib/plan/day-facts.ts). */
  facts?: DayFacts
  /** Lo que ha dicho que no quiere. */
  rejected?: readonly Rejection[]
  /** Lo que se comprometió a hacer esta semana y aún no ha hecho. */
  weekGoals?: readonly string[]
  /** Áreas que van con sus días mejores (lib/plan/patterns.ts). */
  lifts?: readonly AreaId[]
  /** El momento del día en que le salen las cosas (lib/plan/patterns.ts). */
  goodMoment?: Moment | null
}

export function proposeDay(input: ProposeInput): ProposalDraft[] {
  const { date, facts } = input
  const rejected = input.rejected ?? []
  const all = input.history.filter((h) => h.date < date)
  // Un día en que no hizo nada de nada no dice qué le cuesta: seguramente ni miró Mentax.
  const alive = new Set(all.filter((h) => h.done).map((h) => h.date))
  const useful = all.filter((h) => alive.has(h.date))
  const banned = (title: string) => rejected.some((r) => r.kind === 'never' && sameIdea(r.title, title))
  const drafts: ProposalDraft[] = []
  const short = !!(facts?.heavy || facts?.rough)

  // Lo que prometió el domingo, si la semana avanza y sigue sin hacer.
  let room = Math.min(input.maxAreas ?? MAX_AREA_PROPOSALS, MAX_AREA_PROPOSALS, facts?.heavy ? 1 : facts?.rough ? 2 : MAX_AREA_PROPOSALS)
  if (room > 0 && !facts?.rough && weekdayIndex(date) >= 2 && !all.some((h) => h.templateId === WEEK_TEMPLATE && daysBetween(h.date, date) < 2)) {
    const promised = (input.weekGoals ?? []).find((g) => g.trim().length >= 4 && g.length <= 75 && !banned(g) && !rejected.some((r) => sameIdea(r.title, g) && daysBetween(r.date, date) < 3) && !facts?.already.some((t) => sameIdea(t, g)))
    if (promised) {
      room -= 1
      drafts.push({ title: promised.trim(), moment: facts?.past.includes('afternoon') ? 'night' : 'afternoon', origin: 'mentax', templateId: WEEK_TEMPLATE, level: 'normal', note: 'Te comprometiste el domingo' })
    }
  }

  const examEve = facts?.exam?.days === 1
  // Las tareas de cada área que hoy tienen sentido, de mejor a peor.
  const fixed = new Set(input.exclude ?? [])
  const optionsOf = (area: AreaId): Template[] => {
    const wanted = new Set(input.prefer?.[area] ?? [])
    const shown = (t: Template) => all.filter((h) => h.templateId === t.id)
    const useless = (t: Template) => {
      const own = shown(t).filter((h) => !h.ai)
      return own.length >= USELESS_AFTER && !own.some((h) => h.done) && daysBetween(latest(own)!, date) < USELESS_REST
    }
    const rested = (t: Template) => {
      // Quitarla también cuenta como haber salido.
      const last = [latest(shown(t)), ...rejected.filter((r) => r.templateId === t.id).map((r) => r.date)].filter((d) => d !== undefined).sort().at(-1)
      return !last || daysBetween(last, date) >= Math.max(2, t.every ?? 0)
    }
    const fit = TEMPLATES.filter((t) => t.area === area && !fixed.has(t.id) && (!t.chosenOnly || wanted.has(t.id)) && suits(t, facts) && rested(t) && !useless(t) && !isResting(t.id, rejected, date) && !banned(t.normal) && !banned(t.easy) && !drafts.some((d) => sameIdea(d.title, t.normal)))
    // La víspera de un examen, de dormir solo sirve lo de esta noche.
    const tonight = examEve && area === 'sleep' ? fit.filter((t) => t.moment === 'night') : fit
    // Primero las que encajan con lo que contó; si no queda ninguna, otra del área.
    const preferred = tonight.filter((t) => wanted.has(t.id))
    const noes = (t: Template) => rejected.filter((r) => r.templateId === t.id).length
    return ranked(preferred.length ? preferred : tonight, (t) => freshness(latest(shown(t)), date, 14) + rateOf(useful.filter((h) => h.templateId === t.id && !h.ai), noes(t)) * 0.8 + (t.moment === input.goodMoment ? 0.15 : 0), (t) => t.id, date)
  }

  // Las áreas: la que hace más que no sale, contando también lo que suele hacer y lo que hoy viene a cuento.
  const boost = (a: AreaId) => (examEve && a === 'sleep' ? 0.8 : 0) + (facts?.rough && ['mind', 'people', 'sleep'].includes(a) ? 0.5 : 0) + (facts && !facts.school && ['people', 'home'].includes(a) ? 0.15 : 0) + (input.lifts?.includes(a) ? 0.25 : 0)
  const pastOf = (a: AreaId) => all.filter((h) => h.area === a)
  const areas = ranked([...new Set(input.areas)], (a) => freshness(latest(all.filter((h) => h.area === a)), date, 7) + rateOf(useful.filter((h) => h.area === a), rejected.filter((r) => r.area === a).length) * 0.3 + boost(a), (a) => a, date)
  for (const area of areas) {
    if (room <= 0) break
    const [template] = optionsOf(area)
    if (!template) continue
    room -= 1
    const past = pastOf(area)
    const starting = past.length === 0 && (input.startEasy ?? []).includes(area)
    const { level: base, hard, going } = levelFrom(past)
    const level = starting || short ? 'easy' : base
    const title = level === 'easy' ? template.easy : template.normal
    const note =
      examEve && area === 'sleep' ? `Mañana tienes examen de ${facts!.exam!.subject}`
      : facts?.rough ? 'Algo suave para hoy'
      : facts?.heavy ? 'Hoy vas con mucho: algo corto'
      : hard ? 'Versión fácil: estos días ha costado'
      : starting ? `${AREA_NOTE[area]} · para empezar suave`
      : going ? `${AREA_NOTE[area]} · vas muy bien`
      : input.lifts?.includes(area) ? `${AREA_NOTE[area]} · suele ir con tus días buenos`
      : AREA_NOTE[area]
    drafts.push({ title: facts?.occupation === 'work' ? forWork(title) : title, moment: template.moment, origin: 'mentax', templateId: template.id, level, note, area })
  }

  // Objetivos: hasta dos. Primero los que tienen la fecha encima o van por detrás; los de largo plazo, cada varios días.
  /** Tres seguidas sin hacer: insistir a diario no ayuda. */
  const stuck = (id: string) => {
    const last = all.filter((h) => h.objectiveId === id).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 3)
    return last.length === 3 && last.every((h) => !h.done)
  }
  const goals = input.objectives
    .filter((o) => o.status === 'active' && !(o.due && o.due < date))
    .map((o) => ({ o, last: latest(all.filter((h) => h.objectiveId === o.id)), pressure: goalPressure(o, date) }))
    .filter(({ o, last, pressure }) => !last || pressure?.urgent || daysBetween(last, date) >= Math.max(GOAL_EVERY[o.horizon ?? 'short'], stuck(o.id) ? 3 : 0))
    .filter(({ o }) => !rejected.some((r) => r.objectiveId === o.id && r.kind === 'today' && daysBetween(r.date, date) < 2))
  const maxGoals = short ? 1 : MAX_GOAL_PROPOSALS
  const chosen = ranked(goals, (g) => freshness(g.last, date, 7) + (g.pressure?.urgent ? 1.5 : 0), (g) => g.o.id, date).slice(0, facts?.past.includes('afternoon') ? 0 : maxGoals)
  // Lo de los objetivos, a la hora en que le salen las cosas; si no se sabe, por la tarde.
  const goalMoment: Moment = input.goodMoment && !facts?.past.includes(input.goodMoment) && !(input.goodMoment === 'morning' && facts?.school) ? input.goodMoment : 'afternoon'
  for (const { o, pressure } of chosen) {
    const past = all.filter((h) => h.objectiveId === o.id)
    const lastOf = (id: string) => latest(past.filter((h) => h.templateId === id))
    const name = shorten(o.title)
    const blocked = stuck(o.id)
    const fit = GOAL_TEMPLATES.filter((t) => {
      if (t.id === GOAL_WHEN && !blocked) return false
      const last = lastOf(t.id)
      return (!last || daysBetween(last, date) >= Math.max(2, t.every ?? 0)) && !rejected.some((r) => r.objectiveId === o.id && r.templateId === t.id && r.kind === 'never')
    })
    const [template] = ranked(fit, (t) => freshness(lastOf(t.id), date, 14) + (t.id === GOAL_WHEN ? 1 : t.every ? -0.3 : 0), (t) => t.id + o.id, date)
    if (!template) continue
    const { level: base, hard } = levelFrom(past)
    const level = short ? 'easy' : base
    const title = (level === 'easy' ? template.easy : template.normal).replace('{t}', name)
    drafts.push({ title, moment: goalMoment, origin: 'goal', templateId: template.id, level, note: template.id === GOAL_WHEN ? 'Se te está atascando: con día y hora sale más' : hard ? 'Versión fácil: estos días ha costado' : pressure ? pressure.text.replace(/^./, (c) => c.toUpperCase()) : `Para «${name}»`, objectiveId: o.id })
  }
  return drafts
}

function shorten(title: string, max = 40): string {
  const clean = title.trim().replace(/\s+/g, ' ')
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean
}

/**
 * La primera tarea que Mentax propondría para un área: la que mejor encaja con lo que contaste de esa área
 * (`prefer`, de lib/plan/area-questions.ts) o, si no contestaste, la primera del banco.
 */
export function firstTaskFor(area: AreaId, prefer: readonly string[] = []): Template | undefined {
  for (const id of prefer) {
    const t = TEMPLATES.find((x) => x.id === id && x.area === area)
    if (t) return t
  }
  return TEMPLATES.find((t) => t.area === area && !t.chosenOnly)
}

export const areaNote = (area: AreaId) => AREA_NOTE[area] ?? AREA_LABEL[area]
