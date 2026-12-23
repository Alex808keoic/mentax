/**
 * Qué recuerda Mentax al contestarte: de todo lo que has contado (la memoria, todas tus noches, tus respuestas
 * iniciales…), solo lo que tiene que ver con lo que escribes AHORA. Si hablas de tu abuelo, busca lo que contaste
 * de tu abuelo aunque fuera hace meses; si no hablas de tus amigos, a la IA no le llega nada de tus amigos y no
 * puede contestarte como si lo hubieras dicho hoy.
 *
 * Funciones puras. Compara palabras importantes (por su raíz) y unos pocos temas de siempre.
 */
import { parseDayKey } from '../dates'
import type { DayKey } from '../model'

const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

/** Palabras que salen en cualquier reflexión y no dicen de qué va. */
const COMMON = new Set(
  plain(`para pero como cuando donde porque aunque desde hasta entre sobre segun durante mientras tambien tampoco entonces luego despues antes ahora
  todo toda todos todas nada algo alguien nadie alguno alguna algun algunos algunas ningun ninguna mucho mucha muchos muchas poco poca pocos pocas
  este esta esto estos estas estes esos esas aquel aquella ellos ellas nosotros usted unos unas otro otra otros otras mismo misma cada cual quien
  hoy ayer manana tarde noche noches dias semana semanas hora horas rato momento momentos tiempo veces siempre nunca casi igual mayoria resto parte
  estar estoy estaba estuve estado estan estamos sido siendo eres somos eran fueron fuera haber habia hubo hecho hacer hago hace hacia hice hizo haciendo haria
  tener tengo tiene tienen tenia tuve tuvo tenido tener poder puedo puede podia pude podria querer quiero quiere queria quise quisiera deber debo deberia
  decir digo dice dije dijo dicho pasar pasa paso pasado creer creo creia cree parece parecia pensar pienso pense pensaba saber sabia verdad
  siento sentir senti sentia sentirme siente sienten gusta gusto gustaria llevar llevo poner puse dejar deje seguir sigo empezar empece acabar acabe volver volvi salir quedar
  hablar hable hablado hablo hablando contar cuento conte despertar desperte levantar levante levantarme levanta desayunar desayune comer comi cenar cene
  bien mejor peor buen bueno buena buenos buenas malo mala malos malas positivo negativo gran grande cosa cosas forma manera tipo vida persona personas gente
  solo sola mas menos muy tanto tanta tan bastante demasiado incluso ademas osea bueno vale realmente simplemente
  nuevo nueva primer primera primero ultimo ultima tus mis sus nuestro nuestra contigo conmigo`).split(/\s+/),
)

/** Raíz aproximada: «abuelos»/«abuela» → «abuel», «entrené»/«entrenar» → «entren». */
const stem = (word: string) => word.replace(/s$/, '').replace(/[aeiou]$/, '').slice(0, 6)

/** Palabras distintas para un mismo tema (raíces ya sin tildes). */
const THEMES: Record<string, RegExp> = {
  amigos: /^(amig|amistad|coleg|companer)/,
  madre: /^(madre|mama)$/,
  padre: /^(padre|papa)$/,
  padres: /^(padres)$/,
  abuelos: /^(abuel|yay[oa]|iai[oa])/,
  trato: /^(respet|burl|insult|molest|humill|desprec|limites?$|metieron$|rieron$|ignoran?$)/,
  dormir: /^(dorm|duerm|durm|sueno|insomn|cansad|cansanc|madrug|desvel)/,
  estudio: /^(estudi|examen|deberes$|instituto$|colegio$|clases?$|notas$|profes)/,
  deporte: /^(entren|gym$|gimnas|balonces|basket$|partidos?$|deport|pesas$)/,
  movil: /^(movil|pantalla|tiktok$|instagram$|redes$|youtube$)/,
  dinero: /^(dinero$|euros?$|gast|ahorr|compre$|comprar)/,
  desanimo: /^(trist|llor|deprim|desanim|hundid|bajon)/,
  nervios: /^(ansiedad|ansios|agobi|estres|nervios|ray(ad|ar|e$|o$))/,
  enfado: /^(enfad|rabia$|cabre|discut|discus|bronca|pele)/,
}

/** De qué habla un texto: raíces de sus palabras importantes y temas. */
export function topicsOf(text: string): Set<string> {
  const out = new Set<string>()
  for (const word of plain(text).match(/[a-z0-9]+/g) ?? []) {
    if (word.length < 3 || COMMON.has(word)) continue
    for (const [theme, pattern] of Object.entries(THEMES)) if (pattern.test(word)) out.add(`#${theme}`)
    if (word.length >= 4) {
      const s = stem(word)
      if (s.length >= 3 && !/^\d+$/.test(s)) out.add(s)
    }
  }
  return out
}

/** Los elementos que hablan de lo mismo que `now`, de más a menos relacionados (a igualdad, en su orden). */
export function relatedTo<T>(now: string, items: readonly T[], textOf: (item: T) => string, max = Infinity): T[] {
  const topics = topicsOf(now)
  if (!topics.size) return []
  const all = items.map((item) => ({ item, topics: topicsOf(textOf(item)) }))
  // Lo que se repite en casi todo pesa menos que lo particular.
  const weight = new Map([...topics].map((t) => [t, 1 / (1 + Math.log(Math.max(1, all.filter((a) => a.topics.has(t)).length)))]))
  return all
    .map((a, order) => ({ item: a.item, order, score: [...a.topics].reduce((sum, t) => sum + (weight.get(t) ?? 0), 0) }))
    .filter((a) => a.score > 0)
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, max)
    .map((a) => a.item)
}

/** De un texto, solo las frases que hablan de lo mismo que `now` (en su orden): el resto de ese día no viene a cuento. */
export function relatedPart(now: string, text: string): string {
  const sentences = text.split(/(?<=[.!?…])\s+|\n+/).map((s) => s.trim()).filter(Boolean)
  const keep = new Set(relatedTo(now, sentences, (s) => s))
  return sentences.filter((s) => keep.has(s)).join(' ')
}

/** Cuándo lo contó, dicho como lo diría una persona, visto desde `today`. */
export function whenTold(date: DayKey, today: DayKey): string {
  const days = Math.round((parseDayKey(today).getTime() - parseDayKey(date).getTime()) / 86_400_000)
  if (days <= 0) return 'ese mismo día'
  if (days === 1) return 'el día anterior'
  if (days < 14) return `hace ${days} días`
  if (days < 60) return `hace ${Math.round(days / 7)} semanas`
  return `hace ${Math.round(days / 30)} meses`
}
