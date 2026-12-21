/**
 * Journaling: la página de cada día puede tener varias entradas, y cada una puede partir de una pregunta guía.
 * Funciones puras.
 *
 * - `dayText` / `dayChat`: todo lo que escribió ese día (las entradas de antes y la actual), para la IA, el
 *   «¿lo he cumplido?» y la galleta.
 * - Preguntas guía: las propone la IA cada día; si no hay IA, salen de este banco, sin repetir las recientes.
 */
import type { AreaId, ChatLine, DayKey, Night } from '../model'

/** Todas las entradas del día con su texto, de la más antigua a la actual. */
export function dayEntries(n: Night): { prompt: string | null; text: string; chat: ChatLine[] }[] {
  const earlier = (n.entries ?? []).map((e) => ({ prompt: e.prompt, text: e.text, chat: e.chat }))
  const current = n.text.trim() ? [{ prompt: n.prompt ?? null, text: n.text, chat: n.chat }] : []
  return [...earlier, ...current].filter((e) => e.text.trim())
}

/** Lo que escribió ese día, entrada a entrada; con la pregunta guía delante si partió de una. */
export function dayText(n: Night): string {
  return dayEntries(n)
    .map((e) => (e.prompt ? `(${e.prompt}) ${e.text.trim()}` : e.text.trim()))
    .join('\n\n')
}

/** Lo que habló con Mentax ese día, en todas las entradas. */
export function dayChat(n: Night): ChatLine[] {
  return dayEntries(n).flatMap((e) => e.chat)
}

/** La opción fija para contar el día (siempre la primera; no cuenta como pregunta usada). */
export const DAY_PROMPT = '¿Qué te ha pasado hoy?'
export const LATE_DAY_PROMPT = '¿Qué te pasó ayer?'

/** Las preguntas guía que ya usó (las más recientes primero), para no repetirlas. */
export function usedPrompts(nights: readonly Night[]): string[] {
  return [...nights]
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .flatMap((n) => [n.prompt ?? null, ...(n.entries ?? []).map((e) => e.prompt)])
    .filter((p): p is string => !!p && p !== DAY_PROMPT && p !== LATE_DAY_PROMPT)
}

/** Preguntas guía de reserva. Para pensar, no para contar el día: sobre ti, lo que sientes y lo que aprendes. */
export const GENERAL_PROMPTS: readonly string[] = [
  '¿Qué te ha rondado la cabeza hoy, aunque no se lo hayas dicho a nadie?',
  '¿Qué emoción ha mandado hoy y de dónde crees que venía?',
  '¿En qué momento de hoy has sido más tú?',
  '¿Qué te ha quitado energía hoy y qué te la ha dado?',
  '¿Qué harías distinto si pudieras repetir hoy?',
  '¿Qué te estás diciendo últimamente que no es del todo verdad?',
  '¿Qué has hecho esta semana que te enorgullezca, aunque sea pequeño?',
  '¿Qué estás evitando y por qué crees que lo evitas?',
  '¿Qué has aprendido de ti hoy?',
  '¿Qué te preocupa ahora mismo? ¿Qué parte depende de ti?',
  '¿A quién te gustaría parecerte más y en qué?',
  '¿Qué necesitas ahora mismo que no te estás dando?',
  '¿Qué cosa pequeña de hoy te gustaría recordar dentro de un año?',
  '¿Qué opinión de los demás te ha pesado hoy más de la cuenta?',
  '¿En qué momento de hoy has tenido calma? ¿Qué tenía ese momento?',
  'Si tu mejor amigo hubiera tenido tu día, ¿qué le dirías?',
  '¿Qué hábito te está acercando a la persona que quieres ser? ¿Y cuál te aleja?',
  '¿Qué te ha sorprendido de ti esta semana?',
  '¿Qué decisión tienes pendiente y qué te frena?',
  '¿Por qué das las gracias hoy, de verdad y en concreto?',
]

const AREA_PROMPTS: Partial<Record<AreaId, readonly string[]>> = {
  health: ['¿Cómo ha estado tu cuerpo hoy y qué te estaba pidiendo?', '¿Qué te cuesta más de cuidarte y por qué crees que es?'],
  sport: ['¿Qué sientes antes de entrenar y qué sientes después?', '¿Qué te dice el deporte de cómo eres cuando algo cuesta?'],
  sleep: ['¿Qué te quita el sueño últimamente, de verdad?', '¿Cómo te notas los días que duermes bien comparado con los que no?'],
  study: ['¿Qué te ha costado concentrarte hoy y qué lo ha provocado?', '¿Para qué estudias o trabajas, con tus palabras y no las de otros?'],
  home: ['¿Cómo te influye el orden (o el desorden) de tu sitio en cómo te sientes?'],
  people: ['¿Con quién has estado a gusto hoy y por qué?', '¿Hay alguna relación que te esté pesando? ¿Qué parte es tuya?'],
  money: ['¿Qué has comprado o querido comprar hoy y qué buscabas en realidad?'],
  mind: ['¿Qué pensamiento se te ha repetido hoy?', '¿Qué cosa buena ha pasado hoy que casi se te escapa?'],
  habits: ['¿En qué momento te ha tentado hoy ese mal hábito y qué estabas sintiendo justo antes?'],
}

const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)

/**
 * Tres preguntas de reserva para el día: una de sus áreas (si hay) y el resto generales, distintas cada día y
 * sin repetir las que usó hace poco.
 */
export function localPrompts(date: DayKey, areas: readonly AreaId[], used: readonly string[], count = 3): string[] {
  const recent = new Set(used.slice(0, 30))
  const seed = hash(date)
  const fromAreas = areas.flatMap((a) => AREA_PROMPTS[a] ?? []).filter((p) => !recent.has(p))
  const general = GENERAL_PROMPTS.filter((p) => !recent.has(p))
  const pool = general.length >= count ? general : [...GENERAL_PROMPTS]
  const out: string[] = []
  if (fromAreas.length) out.push(fromAreas[seed % fromAreas.length])
  for (let i = 0; out.length < count && i < pool.length; i++) {
    const p = pool[(seed + i * 7) % pool.length]
    if (!out.includes(p)) out.push(p)
  }
  for (const p of pool) if (out.length < count && !out.includes(p)) out.push(p)
  return out
}
