/**
 * Frases de la galleta de la suerte cuando no hay IA (sin conexión o si falla). Cambian cada día y no se
 * repiten en un mes. Tono cercano, para empezar la mañana con ganas.
 */
import type { DayKey } from '../model'

export const LOCAL_PHRASES: readonly string[] = [
  'No hace falta que hoy sea perfecto. Con que empieces, ya le ganas a ayer.',
  'Lo difícil es empezar. Lo demás va saliendo.',
  'Hoy cuenta aunque nadie lo vea.',
  'Un paso pequeño sigue siendo un paso.',
  'Tú decides cómo empieza el día, no la alarma.',
  'Ayer ya pasó. Hoy tienes un día entero para ti.',
  'No compitas con nadie. Solo con quien eras ayer.',
  'Las ganas llegan cuando ya has empezado, no antes.',
  'Hazlo por el tú de esta noche, que se va a alegrar.',
  'Si te cuesta, hazlo en pequeño. Pero hazlo.',
  'Hoy puede ser el día que luego recuerdes.',
  'Ser constante gana a ser perfecto.',
  'No tienes que poder con todo. Solo con lo de hoy.',
  'Lo que haces cada día dice más de ti que lo que haces de vez en cuando.',
  'Hoy, un poco mejor. Mañana, otro poco.',
  'El día de hoy no se repite. Aprovéchalo a tu manera.',
  'Cuidarte también es productivo.',
  'Empieza por lo fácil y deja que te arrastre.',
  'Te mereces un día en el que estés orgulloso de ti.',
  'Las cosas grandes están hechas de días normales bien hechos.',
  'Si fallas una vez, no pasa nada. Si lo dejas, sí.',
  'Hoy no busques motivación: busca empezar.',
  'Eres más capaz de lo que te dices por las mañanas.',
  'Lo importante no es ir rápido, es no parar.',
  'Hoy, haz algo que tu futuro tú te vaya a agradecer.',
  'Un buen día se construye a ratos.',
  'No esperes al lunes. Hoy también vale.',
  'Ríete un poco hoy. También cuenta.',
  'Hacer la cama es ganar la primera batalla del día.',
  'Respira. Vas mejor de lo que crees.',
  'Hoy elige una cosa y hazla bien.',
]

function seed(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}

/** La frase local de un día: recorre la lista en un orden propio de cada persona, sin repetir en un mes. */
export function localPhrase(date: DayKey, salt = ''): string {
  const [y, m, d] = date.split('-').map(Number)
  const dayNumber = Math.floor(Date.UTC(y, m - 1, d) / 86_400_000)
  const offset = seed(salt) % LOCAL_PHRASES.length
  return LOCAL_PHRASES[(dayNumber + offset) % LOCAL_PHRASES.length]
}
