/**
 * Las preguntas de cada área de mejora, las que haría alguien especializado en ese tema: dónde estás ahora y qué
 * es concretamente lo que quieres cambiar. Salen en las preguntas iniciales, una pantalla por área elegida.
 *
 * - Lo que contestas elige qué tareas propone Mentax en esa área (`templates`).
 * - Si dices que estás en el punto más bajo (`easy`), empiezas por la versión fácil.
 * - Todo llega a la IA como frases (`areaLines`).
 */
import { AREA_LABEL, type AreaId } from '../model'

/** Como mucho, 5 áreas: las más importantes. */
export const MAX_AREAS = 5

export interface AreaOption {
  id: string
  label: string
  sub?: string
  /** Las tareas de su área que encajan con esta respuesta, por orden de preferencia. */
  templates?: readonly string[]
  /** Respuesta de «estoy empezando»: las primeras tareas de esta área, en su versión fácil. */
  easy?: boolean
}

export interface AreaQuestion {
  id: string
  title: string
  /** Una línea de ayuda debajo de la pregunta. */
  sub?: string
  kind: 'single' | 'multi'
  /** Para las de elegir varias. */
  max?: number
  options: readonly AreaOption[]
}

export interface AreaBlock {
  title: string
  sub: string
  questions: readonly AreaQuestion[]
}

/** Respuestas: área → pregunta → opciones elegidas. */
export type AreaAnswers = Partial<Record<AreaId, Record<string, string[]>>>

export const AREA_QUESTIONS: Record<AreaId, AreaBlock> = {
  health: {
    title: 'Hablemos de tu salud',
    sub: 'Para proponerte lo que de verdad te hace falta.',
    questions: [
      {
        id: 'now',
        title: '¿Cómo te cuidas ahora mismo?',
        kind: 'single',
        options: [
          { id: 'good', label: 'Bastante bien' },
          { id: 'some', label: 'A ratos' },
          { id: 'little', label: 'Poco, quiero empezar', easy: true },
        ],
      },
      {
        id: 'focus',
        title: '¿Qué quieres cuidar más?',
        kind: 'multi',
        max: 3,
        options: [
          { id: 'water', label: 'Beber más agua', templates: ['health-water', 'health-bottle'] },
          { id: 'food', label: 'Comer mejor', templates: ['health-fruit', 'health-veg'] },
          { id: 'junk', label: 'Menos dulces y comida basura', templates: ['health-junk'] },
          { id: 'breakfast', label: 'Desayunar bien', templates: ['health-breakfast'] },
          { id: 'walk', label: 'Caminar más', templates: ['health-walk'] },
          { id: 'outdoors', label: 'Más aire libre y sol', templates: ['health-sun'] },
        ],
      },
    ],
  },
  sport: {
    title: 'Hablemos de moverte',
    sub: 'Si entrenas con Axthletics, tu entreno también saldrá en Hoy.',
    questions: [
      {
        id: 'now',
        title: '¿Cuánto te mueves ahora?',
        kind: 'single',
        options: [
          { id: 'none', label: 'Casi nada', easy: true },
          { id: 'some', label: '1 o 2 días a la semana' },
          { id: 'often', label: '3 días o más' },
        ],
      },
      {
        id: 'focus',
        title: '¿Qué buscas?',
        kind: 'multi',
        max: 3,
        options: [
          { id: 'fit', label: 'Ponerme en forma', templates: ['sport-walk', 'sport-stairs'] },
          { id: 'strength', label: 'Ganar fuerza', templates: ['sport-pushups', 'sport-core'] },
          { id: 'flex', label: 'Flexibilidad', templates: ['sport-stretch'] },
          { id: 'weight', label: 'Perder peso', templates: ['sport-walk', 'sport-stairs'] },
          { id: 'practice', label: 'Mejorar en mi deporte', templates: ['sport-practice'] },
          { id: 'habit', label: 'Hacerlo cada semana sin fallar', templates: ['sport-walk', 'sport-stretch'] },
        ],
      },
    ],
  },
  sleep: {
    title: 'Hablemos de tu sueño',
    sub: 'Dormir bien cambia cómo te va todo lo demás.',
    questions: [
      {
        id: 'now',
        title: '¿Cómo te levantas normalmente?',
        kind: 'single',
        options: [
          { id: 'rested', label: 'Descansado' },
          { id: 'tired', label: 'Algo cansado' },
          { id: 'exhausted', label: 'Muy cansado', easy: true },
        ],
      },
      {
        id: 'focus',
        title: '¿Qué te pasa con el sueño?',
        kind: 'multi',
        max: 3,
        options: [
          { id: 'late', label: 'Me acuesto tarde', templates: ['sleep-time'] },
          { id: 'fall', label: 'Me cuesta dormirme', templates: ['sleep-read', 'sleep-coffee'] },
          { id: 'phone', label: 'El móvil en la cama', templates: ['sleep-screens'] },
          { id: 'irregular', label: 'Cada día a una hora distinta', templates: ['sleep-wake', 'sleep-time'] },
          { id: 'nap', label: 'Siestas muy largas', templates: ['sleep-nap'] },
        ],
      },
    ],
  },
  study: {
    title: 'Hablemos de tus estudios o tu trabajo',
    sub: 'Para que lo que te propongo te ayude de verdad a rendir.',
    questions: [
      {
        id: 'now',
        title: '¿Cómo lo llevas ahora?',
        kind: 'single',
        options: [
          { id: 'good', label: 'Al día' },
          { id: 'behind', label: 'Algo atrasado' },
          { id: 'lost', label: 'Bastante perdido', easy: true },
        ],
      },
      {
        id: 'focus',
        title: '¿Qué te cuesta más?',
        kind: 'multi',
        max: 3,
        options: [
          { id: 'start', label: 'Ponerme a ello', templates: ['study-start', 'study-focus'] },
          { id: 'focus', label: 'Concentrarme', templates: ['study-focus'] },
          { id: 'organize', label: 'Organizarme', templates: ['study-plan', 'study-desk'] },
          { id: 'remember', label: 'Que se me quede lo que estudio', templates: ['study-review'] },
          { id: 'exams', label: 'Exámenes o entregas', templates: ['study-exam', 'study-review'] },
        ],
      },
    ],
  },
  home: {
    title: 'Hablemos de tu orden',
    sub: 'Un sitio ordenado ayuda a tener la cabeza en orden.',
    questions: [
      {
        id: 'now',
        title: '¿Cómo está tu cuarto ahora mismo?',
        kind: 'single',
        options: [
          { id: 'tidy', label: 'Ordenado' },
          { id: 'mixed', label: 'Regular' },
          { id: 'messy', label: 'Un desastre', easy: true },
        ],
      },
      {
        id: 'focus',
        title: '¿Qué quieres mejorar?',
        kind: 'multi',
        max: 3,
        options: [
          { id: 'room', label: 'Tener el cuarto recogido', templates: ['home-room'] },
          { id: 'bed', label: 'Hacer la cama', templates: ['home-bed'] },
          { id: 'clothes', label: 'La ropa', templates: ['home-clothes'] },
          { id: 'help', label: 'Ayudar más en casa', templates: ['home-help', 'home-dishes'] },
        ],
      },
    ],
  },
  people: {
    title: 'Hablemos de tu gente',
    sub: 'Las personas que te rodean también son parte de tu rutina.',
    questions: [
      {
        id: 'now',
        title: '¿Cómo están tus relaciones ahora?',
        kind: 'single',
        options: [
          { id: 'good', label: 'Bien' },
          { id: 'distant', label: 'Algo distantes' },
          { id: 'hard', label: 'Pasando un mal momento', easy: true },
        ],
      },
      {
        id: 'focus',
        title: '¿Con quién quieres mejorar?',
        kind: 'multi',
        max: 3,
        options: [
          { id: 'family', label: 'Mi familia', templates: ['people-call', 'people-thanks'] },
          { id: 'friends', label: 'Mis amigos', templates: ['people-text', 'people-plan'] },
          { id: 'partner', label: 'Mi pareja', templates: ['people-partner'] },
          { id: 'new', label: 'Conocer gente nueva', templates: ['people-new'] },
          { id: 'fix', label: 'Arreglar algo con alguien', templates: ['people-fix'] },
        ],
      },
    ],
  },
  money: {
    title: 'Hablemos de tu dinero',
    sub: 'Si usas Finax, tus gastos también saldrán en Hoy.',
    questions: [
      {
        id: 'now',
        title: '¿Cómo vas de dinero?',
        kind: 'single',
        options: [
          { id: 'ok', label: 'Bien, ahorro algo' },
          { id: 'tight', label: 'Justo' },
          { id: 'bad', label: 'Se me va todo', easy: true },
        ],
      },
      {
        id: 'focus',
        title: '¿Qué quieres conseguir?',
        kind: 'multi',
        max: 3,
        options: [
          { id: 'save', label: 'Ahorrar', templates: ['money-save'] },
          { id: 'whims', label: 'Gastar menos en caprichos', templates: ['money-nospend'] },
          { id: 'track', label: 'Saber en qué gasto', templates: ['money-expenses'] },
          { id: 'earn', label: 'Ganar algo de dinero', templates: ['money-earn'] },
        ],
      },
    ],
  },
  mind: {
    title: 'Hablemos de tu cabeza',
    sub: 'Sin prisa. Esto me ayuda a saber cómo acompañarte.',
    questions: [
      {
        id: 'now',
        title: '¿Cómo está tu cabeza últimamente?',
        kind: 'single',
        options: [
          { id: 'calm', label: 'Tranquila' },
          { id: 'busy', label: 'Con muchas cosas' },
          { id: 'heavy', label: 'Me pesa', easy: true },
        ],
      },
      {
        id: 'focus',
        title: '¿Qué te gustaría trabajar?',
        kind: 'multi',
        max: 3,
        options: [
          { id: 'stress', label: 'El estrés o el agobio', templates: ['mind-breathe', 'mind-write'] },
          { id: 'worry', label: 'Darle vueltas a todo', templates: ['mind-write', 'mind-walk'] },
          { id: 'self', label: 'Quererme más', templates: ['mind-self', 'mind-good'] },
          { id: 'calm', label: 'Estar más tranquilo', templates: ['mind-walk', 'mind-breathe'] },
          { id: 'anger', label: 'Controlar el enfado', templates: ['mind-pause'] },
        ],
      },
    ],
  },
  habits: {
    title: 'Hablemos de esos hábitos',
    sub: 'Sin juzgarte: saber cuál es y cuándo pasa es la mitad del trabajo.',
    questions: [
      {
        id: 'which',
        title: '¿Qué hábito quieres quitarte?',
        kind: 'multi',
        max: 3,
        options: [
          { id: 'phone', label: 'El móvil', templates: ['habits-morning', 'habits-bed', 'habits-notif'] },
          { id: 'social', label: 'Las redes sociales', templates: ['habits-social'] },
          { id: 'games', label: 'Los videojuegos', templates: ['habits-games'] },
          { id: 'smoke', label: 'Fumar o vapear', templates: ['habits-smoke'] },
          { id: 'snack', label: 'Picar entre horas', templates: ['habits-snack'] },
          { id: 'later', label: 'Dejarlo todo para luego', templates: ['habits-now'] },
          { id: 'nails', label: 'Morderme las uñas', templates: ['habits-nails'] },
        ],
      },
      {
        id: 'when',
        title: '¿Cuándo te pasa más?',
        kind: 'single',
        options: [
          { id: 'morning', label: 'Nada más despertar' },
          { id: 'afternoon', label: 'Por la tarde' },
          { id: 'night', label: 'Por la noche' },
          { id: 'bored', label: 'Cuando me aburro' },
          { id: 'stress', label: 'Cuando estoy agobiado' },
        ],
      },
      {
        id: 'screen',
        title: '¿Cuánto tiempo estás con el móvil al día?',
        sub: 'Lo puedes mirar en los Ajustes del móvil, en «Bienestar digital».',
        kind: 'single',
        options: [
          { id: '2', label: 'Menos de 2 horas' },
          { id: '4', label: 'Entre 2 y 4 horas' },
          { id: '6', label: 'Entre 4 y 6 horas' },
          { id: '8', label: 'Más de 6 horas' },
        ],
      },
      {
        id: 'screenGoal',
        title: '¿Cuánto te gustaría estar?',
        sub: 'Será una tarea de tu rutina, cada día.',
        kind: 'single',
        options: [
          { id: '1', label: '1 hora' },
          { id: '2', label: '2 horas' },
          { id: '3', label: '3 horas' },
          { id: '4', label: '4 horas' },
        ],
      },
    ],
  },
}

function chosen(area: AreaId, answers: AreaAnswers | undefined): { question: AreaQuestion; options: AreaOption[] }[] {
  const given = answers?.[area]
  if (!given) return []
  return AREA_QUESTIONS[area].questions
    .map((question) => ({ question, options: (given[question.id] ?? []).map((id) => question.options.find((o) => o.id === id)).filter((o): o is AreaOption => !!o) }))
    .filter((c) => c.options.length > 0)
}

/** Las tareas del área que encajan con lo contestado, por orden y sin repetir. */
export function preferredTemplates(area: AreaId, answers: AreaAnswers | undefined): string[] {
  return [...new Set(chosen(area, answers).flatMap((c) => c.options.flatMap((o) => o.templates ?? [])))]
}

/** Las tareas por área que encajan con lo contestado. */
export function preferredByArea(answers: AreaAnswers | undefined): Partial<Record<AreaId, string[]>> {
  const out: Partial<Record<AreaId, string[]>> = {}
  for (const area of Object.keys(answers ?? {}) as AreaId[]) {
    const list = preferredTemplates(area, answers)
    if (list.length) out[area] = list
  }
  return out
}

/** Las áreas donde dijo estar empezando: sus primeras tareas, en versión fácil. */
export function easyAreas(answers: AreaAnswers | undefined): AreaId[] {
  return (Object.keys(answers ?? {}) as AreaId[]).filter((area) => chosen(area, answers).some((c) => c.options.some((o) => o.easy)))
}

/** Lo contestado de cada área, en frases para la IA. */
export function areaLines(answers: AreaAnswers | undefined): string[] {
  return (Object.keys(answers ?? {}) as AreaId[])
    .map((area) => {
      const parts = chosen(area, answers).map((c) => `${c.question.title.replace(/^¿|\?$/g, '')}: ${c.options.map((o) => o.label.toLowerCase()).join(', ')}`)
      return parts.length ? `${AREA_LABEL[area]} — ${parts.join('; ')}` : ''
    })
    .filter(Boolean)
}

/** Las horas de móvil que quiere como máximo al día (si quiere quitar malos hábitos y lo contestó). */
export function screenGoalHours(areas: readonly AreaId[], answers: AreaAnswers | undefined): number | null {
  if (!areas.includes('habits')) return null
  const hours = Number(answers?.habits?.screenGoal?.[0])
  return Number.isFinite(hours) && hours > 0 ? hours : null
}

export const SCREEN_TEMPLATE = 'habits-screen'

/** La tarea diaria del móvil: «Menos de 2 h de móvil hoy». */
export const screenTaskTitle = (hours: number) => `Menos de ${hours} h de móvil hoy`

/** Deja solo las respuestas de las áreas elegidas (si quitas un área, se van sus respuestas). */
export function keepAreas(answers: AreaAnswers | undefined, areas: readonly AreaId[]): AreaAnswers {
  const out: AreaAnswers = {}
  for (const area of areas) if (answers?.[area]) out[area] = answers[area]
  return out
}
