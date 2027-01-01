import type { Profile } from './plan/profile'
/**
 * Modelo de datos del nuevo Mentax (fase 5). Todo vive en el dispositivo (IndexedDB, `lib/store/db.ts`).
 *
 * Tres momentos: por la mañana el plan del día (tareas), por la noche la reflexión, y el domingo el repaso
 * de la semana con el compromiso para la siguiente. Los objetivos van a corto, medio y largo plazo.
 */

/** Fecha local en formato `YYYY-MM-DD`. */
export type DayKey = string

export type Moment = 'morning' | 'afternoon' | 'night'
export const MOMENTS: readonly Moment[] = ['morning', 'afternoon', 'night']
export const MOMENT_LABEL: Record<Moment, string> = { morning: 'Mañana', afternoon: 'Tarde', night: 'Noche' }

/** Lo que la persona quiere mejorar (preguntas iniciales). */
export type AreaId = 'health' | 'sport' | 'sleep' | 'study' | 'home' | 'people' | 'money' | 'mind' | 'habits'
export const AREA_IDS: readonly AreaId[] = ['health', 'sport', 'sleep', 'study', 'home', 'people', 'money', 'mind', 'habits']
export const AREA_LABEL: Record<AreaId, string> = {
  health: 'Salud',
  sport: 'Deporte',
  sleep: 'Sueño',
  study: 'Estudios o trabajo',
  home: 'Orden y casa',
  people: 'Relaciones',
  money: 'Dinero',
  mind: 'Mente y emociones',
  habits: 'Quitar malos hábitos',
}

/** Quién es la persona: las preguntas iniciales. */
/** Además de lo básico, lo que respondió en las preguntas iniciales (`lib/plan/profile.ts`). */
export interface Me extends Profile {
  name: string
  age: number
  /** «07:30» */
  wake: string
  /** «23:30» */
  sleep: string
  areas: AreaId[]
  /**
   * Lo directa que es la IA, de 1 (muy suave) a 5 (muy directa). Empieza en 4 y Mentax lo ajusta solo según
   * cómo le va a la persona (`lib/ai`), no es un ajuste manual.
   */
  directness: number
  createdAt: number
  updatedAt: number
}

/** De dónde sale una tarea. Las de Mentax y las de objetivos son propuestas de un día (`once`). */
export type TaskOrigin = 'mine' | 'mentax' | 'goal'

export interface Task {
  id: string
  title: string
  desc: string
  moment: Moment
  /** Días en que se repite, de lunes (0) a domingo (6). Sin efecto si hay `once`. */
  days: boolean[]
  /** «Solo hoy»: el único día en que aparece. */
  once?: DayKey
  origin: TaskOrigin
  /** Propuestas de Mentax: el área que trabaja y la plantilla de la que sale (para no repetirse). */
  area?: AreaId
  templateId?: string
  /** Propuestas: versión fácil cuando ha costado los últimos días. */
  level?: 'easy' | 'normal'
  /** Propuestas para un objetivo. */
  objectiveId?: string
  /** Lo que se ve debajo del nombre en las propuestas («Versión fácil: estos días ha costado»). */
  note?: string
  /** Propuestas: el nombre lo puso la IA (lib/ai/client.ts, `refinePlan`). */
  ai?: boolean
  createdAt: number
  updatedAt: number
}

/** Una tarea hecha un día. `id` = `${taskId}|${date}`. */
export interface Completion {
  id: string
  taskId: string
  date: DayKey
  at: number
}

/**
 * Cómo fue un día: lo que había en el plan y lo que se hizo. Se guarda al tocar el plan de ese día, así el
 * % de días pasados no cambia aunque luego se borren o cambien tareas. `proposed`: Mentax ya propuso las
 * tareas de ese día (no se vuelven a crear si la persona borra alguna).
 */
export interface DayLog {
  date: DayKey
  total: number
  done: number
  proposed: boolean
  updatedAt: number
}

export type Mood = 1 | 2 | 3 | 4 | 5

/** Lo que contesta Mentax a la reflexión de la noche. */
export interface NightReply {
  mensaje: string
  /** Solo si le hace falta profundizar; si no, null. */
  pregunta: string | null
  /** La frase para seguir mejorando, resaltada al final. */
  frase: string
  /** Cómo parece que ha ido el día, de 1 a 5, leído de lo que escribe (para «Tu ánimo» en AXIS). */
  animo: Mood | null
  /** Solo si lo escrito apunta a algo serio. */
  ayuda: string | null
  createdAt: number
}

export interface ChatLine {
  role: 'me' | 'mentax'
  text: string
  at: number
}

/**
 * Tiempo que la persona quiere dedicar a la reflexión (preguntas iniciales): 2 o 5 minutos, o 0 = sin prisa. Decide
 * cuántas preguntas guían la página. Las noches de antes del 2026-12-31 guardan el que se eligió cada vez.
 */
export type NightMinutes = 2 | 5 | 0

/** Una entrada anterior del mismo día (journaling: se puede escribir más de una vez). Ya no se cambia. */
export interface JournalEntry {
  id: string
  /** La pregunta con la que empezó, si no fue en blanco. */
  prompt: string | null
  /** Las preguntas que fue abriendo después. */
  guide?: string[]
  text: string
  minutes: NightMinutes
  /** «Solo para mí»: nunca se envía a la IA. */
  private?: boolean
  reply?: NightReply
  chat: ChatLine[]
  createdAt: number
}

/**
 * La página del día (journaling). Los campos de arriba son la entrada actual, la última, que todavía se puede
 * cambiar y con la que se sigue hablando; las de antes del mismo día van en `entries`. Para leer todo lo que
 * escribió ese día, `dayText` (lib/plan/journal.ts).
 */
export interface Night {
  date: DayKey
  text: string
  minutes: NightMinutes
  /** Cómo dice la persona que ha ido el día. Manda sobre lo que lea la IA: para usarlo, `dayMood` (lib/plan/journal.ts). */
  mood?: Mood
  /** Lo que ha sentido, con palabras de `FEELINGS` (lib/plan/journal.ts). */
  feelings?: string[]
  /** La pregunta con la que empezó la entrada actual, si no fue en blanco. */
  prompt?: string | null
  /** Las preguntas que fue abriendo después. */
  guide?: string[]
  /** «Solo para mí»: la entrada actual nunca se envía a la IA. */
  private?: boolean
  reply?: NightReply
  /** Si sigue hablando con Mentax después de su respuesta. */
  chat: ChatLine[]
  /** Las entradas anteriores del mismo día, de la más antigua a la más nueva. */
  entries?: JournalEntry[]
  createdAt: number
  updatedAt: number
}

export type Horizon = 'short' | 'medium' | 'long'
export const HORIZONS: readonly Horizon[] = ['short', 'medium', 'long']
export const HORIZON_LABEL: Record<Horizon, string> = { short: 'Corto', medium: 'Medio', long: 'Largo' }
export const HORIZON_RANGE: Record<Horizon, string> = { short: '1–3 meses', medium: '6–12 meses', long: '1–5 años' }

export interface Objective {
  id: string
  title: string
  horizon: Horizon
  /** «Con fecha» (se marca como conseguido) o «con cifra» (se ve el progreso). */
  kind: 'date' | 'count'
  due?: DayKey
  target?: number
  current?: number
  status: 'active' | 'done'
  doneAt?: number
  /** Última vez que Mentax preguntó «¿has completado esta misión?» (lib/plan/checkin.ts). */
  checkedAt?: number
  createdAt: number
  updatedAt: number
}

/** Una tarea de la semana a la que la persona se compromete el domingo. */
export interface WeekGoal {
  id: string
  text: string
  done: boolean
  /** Lo que dijo Mentax la última vez que miró si lo has cumplido (`lib/plan/goal-check.ts`). */
  check?: GoalCheck
}

/** Lo que Mentax cree de un objetivo de la semana, leído solo de tus noches y tu rutina. */
export type GoalVerdict = 'cumplido' | 'aMedias' | 'noCumplido' | 'sinDatos'

/** Una prueba de lo que dice Mentax: una frase tuya de una noche o una tarea de tu rutina, ya comprobadas. */
export type GoalEvidence = { dia: DayKey; fuente: 'noche'; cita: string } | { dia: DayKey; fuente: 'rutina'; cita: string; hecha: boolean }

export interface GoalCheck {
  veredicto: GoalVerdict
  explicacion: string
  pruebas: GoalEvidence[]
  /** Hasta qué día miró (hoy, cuando lo pidió). */
  upTo: DayKey
  /** Si la semana ya había acabado (domingo) cuando miró. */
  weekOver: boolean
  at: number
}

export interface WeekDayStat {
  date: DayKey
  /** null: ese día no había plan o no se abrió Mentax. */
  pct: number | null
}

export interface TaskStat {
  title: string
  done: number
  of: number
}

/** Lo de las cajas de tiempo de una semana (lib/plan/timebox.ts). */
export interface WeekBoxes {
  /** Cosas que acabaron hechas, de las que se empezaron con reloj. */
  done: number
  total: number
  /** Lo que se va viendo de cuánto tardas en cada cosa. */
  rhythm: { name: string; text: string }[]
}

export interface WeekStats {
  /** % de la rutina de la semana (lo hecho entre lo que había). */
  pct: number | null
  /** Racha al cerrar la semana. */
  streak: number
  days: WeekDayStat[]
  /** Objetivos de la semana (los del compromiso del domingo anterior). */
  goalsDone: number
  goalsTotal: number
  best?: TaskStat
  worst?: TaskStat
  boxes?: WeekBoxes
}

/** El repaso del domingo de una semana (lunes `weekStart`) y el compromiso para la siguiente. */
export interface WeekReview {
  weekStart: DayKey
  selfText: string
  stats: WeekStats
  /** `frase` vacía y `ayuda` si Mentax recomendó ayuda profesional. */
  comment?: { comentario: string; frase: string; ayuda?: string | null }
  nextText: string
  nextComment?: string
  /** La ayuda que recomendó Mentax al recoger los objetivos, si la hubo. */
  nextHelp?: string
  /** Los objetivos de la semana siguiente, ya recogidos por Mentax. */
  nextGoals: WeekGoal[]
  committedAt?: number
  createdAt: number
  updatedAt: number
}

// ── Cajas de tiempo (time boxing) ───────────────────────

/** De dónde sale una caja: una tarea del día o algo de Estudios. */
export type BoxSource = 'task' | 'study'
/** Al acabar el tiempo: `soft` avisa y deja ir cerrando; `hard` para. */
export type BoxMode = 'soft' | 'hard'
export type BoxResult = 'done' | 'almost' | 'missing'

/** Aquello a lo que se le puede poner una caja. */
export interface BoxTarget {
  source: BoxSource
  /** El id de la tarea o de lo de Estudios. */
  refId: string
  title: string
  /** Con qué se compara para «Tu ritmo» («Mates»). Sin él, no se compara. */
  group?: string
  /** El color de la asignatura. */
  color?: string
  /** Los minutos que ya tiene puestos (por el plan, el examen o su nombre). */
  minutes?: number
  /** La caja del plan de la tarde a la que corresponde. */
  planId?: string
}

/** Una caja terminada. */
export interface TimeBox {
  id: string
  date: DayKey
  source: BoxSource
  refId: string
  title: string
  group?: string
  planId?: string
  /** Lo que querías dejar hecho, con tus palabras (puede ir vacío). */
  goal: string
  /** Los minutos que calculaste. */
  minutes: number
  mode: BoxMode
  /** Los minutos que has estado de verdad. */
  spent: number
  result: BoxResult
  startedAt: number
  endedAt: number
}

/** La caja en marcha: solo hay una, y solo en este dispositivo. */
export interface ActiveBox extends BoxTarget {
  id: string
  date: DayKey
  goal: string
  minutes: number
  /** Los minutos añadidos con «5 minutos más». */
  extra: number
  mode: BoxMode
  startedAt: number
  /** Desde cuándo corre; null si está en pausa. */
  runningSince: number | null
  /** Lo que llevaba antes de la última pausa (ms). */
  elapsed: number
}

/** Algo que ya tienes a una hora (baloncesto, inglés…). Horas en minutos desde las 00:00. */
export interface BusySlot {
  id: string
  title: string
  from: number
  to: number
  /** De lunes (0) a domingo (6). Sin efecto si hay `once`. */
  days: boolean[]
  once?: DayKey
  /** Su color en el calendario del día. */
  color?: string
  /** Los días que se salta, si se repite (lo has quitado o movido solo ese día). */
  skip?: DayKey[]
}

export interface PlanItem {
  id: string
  source: BoxSource
  refId: string
  minutes: number
  /** A qué hora empieza (minutos desde las 00:00). */
  start: number
}

/** El plan de un día: qué tareas y deberes tienen hora. `to`: tu hora de acabar. */
export interface DayPlan {
  date: DayKey
  from: number
  to: number
  items: PlanItem[]
  createdAt: number
}

/** La galleta de la suerte de un día. */
export interface Cookie {
  date: DayKey
  phrase: string
  source: 'ai' | 'local'
  openedAt?: number
}

export interface Trait {
  titulo: string
  texto: string
}

/** «Tú»: lo que Mentax ha ido viendo de la persona. */
export interface Insights {
  virtudes: Trait[]
  mejorar: Trait[]
  patrones: string[]
  /** Noches leídas para sacarlo. */
  nights: number
  updatedAt: number
}
