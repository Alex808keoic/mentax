/**
 * Las tareas que propone Mentax cada día, según lo que la persona quiere mejorar y sus objetivos.
 *
 * - Cambian cada día y no se repite la misma tarea dos días seguidos.
 * - Se adaptan: si un área lleva dos propuestas sin hacer, la siguiente es la versión fácil.
 * - Se reparten entre las áreas: primero las que hace más que no salen.
 *
 * Función pura y determinista (la misma entrada da el mismo plan), para que se pueda probar.
 */
import { AREA_LABEL, type AreaId, type DayKey, type Moment, type Objective } from '../model'

export interface Template {
  id: string
  area: AreaId
  moment: Moment
  normal: string
  easy: string
  /** Da algo por hecho (que fumas, que tienes pareja…): solo sale si lo elegiste en las preguntas de su área. */
  chosenOnly?: true
}

/** El banco de tareas por área: versión normal y versión fácil. */
export const TEMPLATES: readonly Template[] = [
  { id: 'health-water', area: 'health', moment: 'morning', normal: 'Un vaso de agua al despertar', easy: 'Un vaso de agua al despertar' },
  { id: 'health-fruit', area: 'health', moment: 'afternoon', normal: 'Comer una pieza de fruta', easy: 'Comer una pieza de fruta' },
  { id: 'health-walk', area: 'health', moment: 'afternoon', normal: 'Caminar 20 minutos', easy: 'Caminar 10 minutos' },
  { id: 'health-veg', area: 'health', moment: 'night', normal: 'Verdura en la cena', easy: 'Algo de verdura en la cena' },
  { id: 'health-sun', area: 'health', moment: 'morning', normal: 'Salir 10 minutos a que te dé la luz', easy: 'Abrir la ventana y respirar un minuto' },
  { id: 'sport-stretch', area: 'sport', moment: 'afternoon', normal: '10 minutos de estiramientos', easy: '3 minutos de estiramientos' },
  { id: 'sport-pushups', area: 'sport', moment: 'afternoon', normal: '3 series de flexiones', easy: '1 serie de flexiones' },
  { id: 'sport-walk', area: 'sport', moment: 'afternoon', normal: '30 minutos de ejercicio', easy: '10 minutos de ejercicio' },
  { id: 'sport-stairs', area: 'sport', moment: 'afternoon', normal: 'Subir por las escaleras hoy', easy: 'Subir un tramo de escaleras' },
  { id: 'sport-core', area: 'sport', moment: 'night', normal: '5 minutos de abdominales', easy: '1 minuto de plancha' },
  { id: 'sleep-screens', area: 'sleep', moment: 'night', normal: 'Pantallas fuera media hora antes de dormir', easy: 'Pantallas fuera 10 minutos antes de dormir' },
  { id: 'sleep-time', area: 'sleep', moment: 'night', normal: 'Acostarte a tu hora', easy: 'Acostarte 15 minutos antes que ayer' },
  { id: 'sleep-coffee', area: 'sleep', moment: 'afternoon', normal: 'Nada de cafeína después de comer', easy: 'Nada de cafeína después de las 18:00' },
  { id: 'sleep-read', area: 'sleep', moment: 'night', normal: 'Leer 15 minutos en la cama', easy: 'Leer 5 minutos en la cama' },
  { id: 'study-focus', area: 'study', moment: 'afternoon', normal: '25 minutos de estudio sin móvil', easy: '10 minutos de estudio sin móvil' },
  { id: 'study-plan', area: 'study', moment: 'morning', normal: 'Escribir las 3 cosas importantes de hoy', easy: 'Escribir la cosa más importante de hoy' },
  { id: 'study-review', area: 'study', moment: 'night', normal: 'Repasar 10 minutos lo de hoy', easy: 'Repasar 5 minutos lo de hoy' },
  { id: 'study-desk', area: 'study', moment: 'afternoon', normal: 'Dejar la mesa lista para mañana', easy: 'Quitar tres cosas de la mesa' },
  { id: 'home-bed', area: 'home', moment: 'morning', normal: 'Hacer la cama', easy: 'Estirar las sábanas' },
  { id: 'home-room', area: 'home', moment: 'afternoon', normal: 'Recoger el cuarto 10 minutos', easy: 'Recoger el cuarto 3 minutos' },
  { id: 'home-dishes', area: 'home', moment: 'night', normal: 'Dejar la cocina recogida', easy: 'Llevar tus platos a la cocina' },
  { id: 'home-clothes', area: 'home', moment: 'night', normal: 'Preparar la ropa de mañana', easy: 'Dejar la ropa en su sitio' },
  { id: 'people-text', area: 'people', moment: 'afternoon', normal: 'Escribir a alguien que te importa', easy: 'Mandar un mensaje a un amigo' },
  { id: 'people-call', area: 'people', moment: 'afternoon', normal: 'Llamar a alguien de tu familia', easy: 'Preguntar a alguien de casa qué tal su día' },
  { id: 'people-thanks', area: 'people', moment: 'night', normal: 'Dar las gracias a alguien por algo concreto', easy: 'Pensar en alguien que te ha ayudado' },
  { id: 'people-plan', area: 'people', moment: 'afternoon', normal: 'Proponer un plan a un amigo', easy: 'Contestar los mensajes pendientes' },
  { id: 'money-expenses', area: 'money', moment: 'night', normal: 'Apuntar los gastos de hoy', easy: 'Mirar cuánto has gastado hoy' },
  { id: 'money-nospend', area: 'money', moment: 'morning', normal: 'Hoy, nada de gastos caprichosos', easy: 'Pensártelo una vez antes de comprar algo' },
  { id: 'money-save', area: 'money', moment: 'afternoon', normal: 'Apartar algo para ahorrar', easy: 'Mirar cuánto llevas ahorrado' },
  { id: 'mind-breathe', area: 'mind', moment: 'night', normal: '5 minutos para respirar tranquilo', easy: '1 minuto respirando despacio' },
  { id: 'mind-good', area: 'mind', moment: 'night', normal: 'Pensar en algo que hoy salió bien', easy: 'Pensar en algo que hoy salió bien' },
  { id: 'mind-walk', area: 'mind', moment: 'afternoon', normal: 'Un paseo sin auriculares', easy: '5 minutos sin hacer nada, solo estar' },
  { id: 'mind-write', area: 'mind', moment: 'afternoon', normal: 'Escribir lo que te preocupa y dejarlo ahí', easy: 'Decir en voz alta lo que te preocupa' },
  { id: 'habits-social', area: 'habits', moment: 'afternoon', normal: 'Una hora sin redes por la tarde', easy: '20 minutos sin redes por la tarde' },
  { id: 'habits-bed', area: 'habits', moment: 'night', normal: 'Móvil fuera de la cama', easy: 'Móvil boca abajo en la mesilla' },
  { id: 'habits-morning', area: 'habits', moment: 'morning', normal: 'Nada de móvil la primera media hora', easy: 'Nada de móvil los primeros 10 minutos' },
  { id: 'habits-notif', area: 'habits', moment: 'afternoon', normal: 'Silenciar las notificaciones mientras haces algo', easy: 'Silenciar un grupo que te distrae' },
  // Las que salen según lo que contestas de cada área (lib/plan/area-questions.ts).
  { id: 'health-bottle', area: 'health', moment: 'afternoon', normal: 'Rellenar la botella de agua dos veces', easy: 'Tener una botella de agua cerca' },
  { id: 'health-junk', area: 'health', moment: 'afternoon', normal: 'Hoy, nada de bollería ni chucherías', easy: 'Cambiar un dulce por una fruta' },
  { id: 'health-breakfast', area: 'health', moment: 'morning', normal: 'Desayunar algo con fruta o proteína', easy: 'Desayunar algo antes de salir' },
  { id: 'sport-practice', area: 'sport', moment: 'afternoon', normal: 'Practicar tu deporte 30 minutos', easy: '10 minutos de tu deporte', chosenOnly: true },
  { id: 'sleep-wake', area: 'sleep', moment: 'morning', normal: 'Levantarte a tu hora, también hoy', easy: 'Levantarte a la primera alarma' },
  { id: 'sleep-nap', area: 'sleep', moment: 'afternoon', normal: 'Si echas siesta, que sea de 20 minutos', easy: 'Siesta de menos de media hora' },
  { id: 'study-start', area: 'study', moment: 'afternoon', normal: 'Empezar por lo más difícil durante 15 minutos', easy: 'Abrir la tarea y hacer solo 5 minutos' },
  { id: 'study-exam', area: 'study', moment: 'afternoon', normal: 'Hacer un examen o ejercicio de práctica', easy: 'Repasar un tema 10 minutos', chosenOnly: true },
  { id: 'home-help', area: 'home', moment: 'afternoon', normal: 'Ayudar en casa con una tarea', easy: 'Preguntar en casa en qué puedes ayudar' },
  { id: 'people-partner', area: 'people', moment: 'afternoon', normal: 'Tener un detalle con tu pareja', easy: 'Preguntar a tu pareja qué tal su día', chosenOnly: true },
  { id: 'people-new', area: 'people', moment: 'afternoon', normal: 'Hablar con alguien con quien hablas poco', easy: 'Saludar a alguien con quien no sueles hablar' },
  { id: 'people-fix', area: 'people', moment: 'night', normal: 'Dar el primer paso para arreglar algo con alguien', easy: 'Pensar cómo arreglar algo con alguien', chosenOnly: true },
  { id: 'money-earn', area: 'money', moment: 'afternoon', normal: 'Dar un paso para ganar algo de dinero', easy: 'Apuntar una idea para ganar dinero', chosenOnly: true },
  { id: 'mind-self', area: 'mind', moment: 'night', normal: 'Escribir algo que hiciste bien hoy', easy: 'Decirte algo bueno de ti' },
  { id: 'mind-pause', area: 'mind', moment: 'afternoon', normal: 'Si algo te enfada, respirar 10 segundos antes de contestar', easy: 'Fijarte en qué te ha enfadado hoy' },
  { id: 'habits-games', area: 'habits', moment: 'afternoon', normal: 'Jugar como mucho una hora hoy', easy: 'Jugar media hora menos que ayer', chosenOnly: true },
  { id: 'habits-smoke', area: 'habits', moment: 'afternoon', normal: 'Un cigarro o vapeo menos que ayer', easy: 'Retrasar el primero del día media hora', chosenOnly: true },
  { id: 'habits-snack', area: 'habits', moment: 'afternoon', normal: 'Nada de picar entre horas hoy', easy: 'Cambiar el picoteo por fruta o agua', chosenOnly: true },
  { id: 'habits-now', area: 'habits', moment: 'morning', normal: 'Hacer ya eso que llevas días posponiendo', easy: 'Hacer 2 minutos de eso que llevas posponiendo' },
  { id: 'habits-nails', area: 'habits', moment: 'afternoon', normal: 'Fijarte cuándo te muerdes las uñas y parar', easy: 'Tener las manos ocupadas cuando lo notes', chosenOnly: true },
]

const GOAL_TEMPLATES: readonly { id: string; normal: string; easy: string }[] = [
  { id: 'goal-20', normal: '20 minutos para «{t}»', easy: '5 minutos para «{t}»: solo empezar' },
  { id: 'goal-step', normal: 'Un paso pequeño hacia «{t}»', easy: 'Pensar el paso más pequeño para «{t}»' },
  { id: 'goal-next', normal: 'Decidir y apuntar lo siguiente para «{t}»', easy: 'Mirar cómo vas con «{t}»' },
  { id: 'goal-15', normal: '15 minutos para «{t}»', easy: '5 minutos para «{t}»' },
]

/** Una propuesta pasada y si se hizo. */
export interface ProposalHistory {
  date: DayKey
  templateId?: string
  area?: AreaId
  objectiveId?: string
  done: boolean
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

/** Número estable a partir de un texto (para desempatar igual cada vez). */
function seed(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}

/** Lo más antiguo primero; lo que nunca salió, antes que todo; empates, por la semilla del día. */
function byLeastRecent<T>(items: readonly T[], lastUsed: (item: T) => DayKey | undefined, key: (item: T) => string, date: DayKey): T[] {
  return [...items].sort((a, b) => {
    const la = lastUsed(a) ?? ''
    const lb = lastUsed(b) ?? ''
    if (la !== lb) return la < lb ? -1 : 1
    return seed(date + key(a)) - seed(date + key(b))
  })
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

/** Nivel según lo último: dos propuestas seguidas sin hacer → versión fácil. */
function levelFrom(past: readonly ProposalHistory[]): { level: 'easy' | 'normal'; hard: boolean; going: boolean } {
  const last = [...past].sort((a, b) => (a.date < b.date ? 1 : -1))
  const hard = last.length >= 2 && !last[0].done && !last[1].done
  const going = last.length >= 3 && last.slice(0, 3).every((p) => p.done)
  return { level: hard ? 'easy' : 'normal', hard, going }
}

/** `exclude`: plantillas que ya están en el plan como tareas fijas (las primeras tareas de cada área). */
/**
 * `prefer`: por área, las tareas que encajan con lo que contó: salen antes que las demás.
 * `startEasy`: áreas donde dijo estar empezando: mientras no haya historial, versión fácil.
 */
export function proposeDay(input: { date: DayKey; areas: readonly AreaId[]; objectives: readonly Pick<Objective, 'id' | 'title' | 'status'>[]; history: readonly ProposalHistory[]; exclude?: readonly string[]; maxAreas?: number; prefer?: Partial<Record<AreaId, readonly string[]>>; startEasy?: readonly AreaId[] }): ProposalDraft[] {
  const { date } = input
  const history = input.history.filter((h) => h.date < date)
  const yesterday = new Set(history.filter((h) => h.date === latestDate(history)).map((h) => h.templateId))
  const drafts: ProposalDraft[] = []

  // Áreas: las que hace más que no salen.
  const lastOfArea = (a: AreaId) => latest(history.filter((h) => h.area === a))
  const areas = byLeastRecent([...new Set(input.areas)], lastOfArea, (a) => a, date).slice(0, Math.min(input.maxAreas ?? MAX_AREA_PROPOSALS, MAX_AREA_PROPOSALS))
  for (const area of areas) {
    const fixed = new Set(input.exclude ?? [])
    const wanted = new Set(input.prefer?.[area] ?? [])
    const all = TEMPLATES.filter((t) => t.area === area && !fixed.has(t.id) && (!t.chosenOnly || wanted.has(t.id)))
    const preferred = all.filter((t) => wanted.has(t.id))
    // Primero las que encajan con lo que contó; si todas salieron ayer, otra del área antes que repetir.
    const pool = preferred.length ? preferred : all
    const notYesterday = (list: readonly Template[]) => list.filter((t) => !yesterday.has(t.id))
    const fresh = notYesterday(pool).length ? notYesterday(pool) : notYesterday(all)
    const lastOfTemplate = (t: Template) => latest(history.filter((h) => h.templateId === t.id))
    const [template] = byLeastRecent(fresh.length ? fresh : all, lastOfTemplate, (t) => t.id, date)
    if (!template) continue
    const past = history.filter((h) => h.area === area)
    const fresh0 = past.length === 0 && (input.startEasy ?? []).includes(area)
    const { level: base, hard, going } = levelFrom(past)
    const level = fresh0 ? 'easy' : base
    drafts.push({
      title: level === 'easy' ? template.easy : template.normal,
      moment: template.moment,
      origin: 'mentax',
      templateId: template.id,
      level,
      note: hard ? 'Versión fácil: estos días ha costado' : fresh0 ? `${AREA_NOTE[area]} · para empezar suave` : going ? `${AREA_NOTE[area]} · vas muy bien` : AREA_NOTE[area],
      area,
    })
  }

  // Objetivos: hasta dos, los que hace más que no salen.
  const active = input.objectives.filter((o) => o.status === 'active')
  const lastOfObjective = (o: Pick<Objective, 'id'>) => latest(history.filter((h) => h.objectiveId === o.id))
  for (const objective of byLeastRecent(active, lastOfObjective, (o) => o.id, date).slice(0, MAX_GOAL_PROPOSALS)) {
    const past = history.filter((h) => h.objectiveId === objective.id)
    const fresh = GOAL_TEMPLATES.filter((t) => !yesterday.has(t.id))
    const lastOfTemplate = (t: { id: string }) => latest(past.filter((h) => h.templateId === t.id))
    const [template] = byLeastRecent(fresh.length ? fresh : GOAL_TEMPLATES, lastOfTemplate, (t) => t.id + objective.id, date)
    const { level, hard } = levelFrom(past)
    const title = (level === 'easy' ? template.easy : template.normal).replace('{t}', shorten(objective.title))
    drafts.push({ title, moment: 'afternoon', origin: 'goal', templateId: template.id, level, note: hard ? 'Versión fácil: estos días ha costado' : `Para «${shorten(objective.title)}»`, objectiveId: objective.id })
  }
  return drafts
}

const latest = (list: readonly ProposalHistory[]): DayKey | undefined => latestDate(list)

function latestDate(list: readonly ProposalHistory[]): DayKey | undefined {
  return list.reduce<DayKey | undefined>((max, h) => (max === undefined || h.date > max ? h.date : max), undefined)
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
