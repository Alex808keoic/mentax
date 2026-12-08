/**
 * La galleta de la suerte: el tema de cada día y las frases cuando no hay IA (sin conexión o si falla).
 *
 * - El tema va rotando, así que dos días seguidos nunca hablan de lo mismo.
 * - Las frases son cortas y sencillas, que se entiendan a la primera; no se repiten en mes y medio.
 */
import type { DayKey } from '../model'

/** De qué va la frase de cada día (para la IA). Rota día a día. */
export const COOKIE_THEMES: readonly string[] = [
  'ánimo para empezar el día con ganas',
  'un reto pequeño y concreto para hoy, que se pueda hacer',
  'algo bueno de la persona que se le olvida',
  'su objetivo principal (o lo que más quiere mejorar)',
  'cuidarse: descansar, comer bien o moverse',
  'no rendirse si algo sale mal',
  'disfrutar del día y de su gente',
  'la constancia: lo que suma hacerlo cada día',
]

export const LOCAL_PHRASES: readonly string[] = [
  'Hoy no tiene que ser perfecto. Solo tienes que empezar.',
  'Un paso pequeño también cuenta.',
  'Hoy cuenta, aunque nadie lo vea.',
  'Empieza por lo más fácil. Lo demás vendrá.',
  'Ayer ya pasó. Hoy es un día nuevo.',
  'No te compares con nadie. Solo contigo de ayer.',
  'Las ganas llegan cuando ya has empezado.',
  'Esta noche te vas a alegrar de lo que hagas hoy.',
  'Si cuesta, hazlo en pequeño. Pero hazlo.',
  'Mejor poco cada día que mucho un día.',
  'No tienes que poder con todo. Solo con hoy.',
  'Hoy, un poco mejor que ayer.',
  'Cuidarte también es avanzar.',
  'Estás más cerca de lo que crees.',
  'Si fallas un día, no pasa nada. Mañana sigues.',
  'Eres capaz de más de lo que piensas.',
  'No hace falta correr. Hace falta no parar.',
  'Haz hoy algo que tu yo de mañana te agradezca.',
  'No esperes al lunes. Hoy también vale.',
  'Ríete un rato hoy. También es importante.',
  'Hacer la cama ya es una victoria.',
  'Respira. Lo estás haciendo bien.',
  'Hoy elige una cosa y hazla bien.',
  'Bebe agua y sal un rato al aire libre.',
  'Escribe a alguien que te importa.',
  'Cinco minutos de algo es mejor que nada.',
  'Hoy, menos móvil y más tú.',
  'Lo que haces cada día es lo que te cambia.',
  'Termina una cosa antes de empezar otra.',
  'Date un respiro si lo necesitas. Luego sigue.',
  'Hoy puede ser un buen día. Dale una oportunidad.',
  'Celebra lo pequeño. Suma más de lo que parece.',
  'Haz primero lo que más te cuesta.',
  'Sé amable contigo hoy.',
  'Dormir bien esta noche también es parte del plan.',
  'Una tarea hecha vale más que diez pensadas.',
  'Hoy, intenta estar presente en lo que hagas.',
  'Tu esfuerzo de hoy se notará en unas semanas.',
  'Nadie empieza sabiendo. Todo se aprende.',
  'Hoy vas a hacerlo un poco mejor. Seguro.',
  'Pide ayuda si la necesitas. Es de valientes.',
  'Muévete un poco hoy. Tu cuerpo lo agradece.',
  'Un buen día se hace a ratos.',
  'Hoy no busques motivación. Busca empezar.',
  'Recuerda por qué empezaste.',
]

function seed(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}

const dayNumber = (date: DayKey) => {
  const [y, m, d] = date.split('-').map(Number)
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000)
}

/** El tema de la galleta de un día: cambia cada día y en un orden propio de cada persona. */
export function cookieTheme(date: DayKey, salt = ''): string {
  return COOKIE_THEMES[(dayNumber(date) + (seed(salt) % COOKIE_THEMES.length)) % COOKIE_THEMES.length]
}

/** La frase local de un día: recorre la lista en un orden propio de cada persona, sin repetir en mes y medio. */
export function localPhrase(date: DayKey, salt = ''): string {
  return LOCAL_PHRASES[(dayNumber(date) + (seed(salt) % LOCAL_PHRASES.length)) % LOCAL_PHRASES.length]
}
