import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import type { AIRequestBody } from './contract'
import { cardsFor, describeCards, KNOWLEDGE_CARDS, MAX_CARDS } from './knowledge'
import { fitsGroq, groqSpec, specOf } from './tasks'

/** Cada ficha, con algo que escribiría una persona de verdad. Inventado. */
const SAID: Record<string, string> = {
  duelo: 'hoy se ha muerto mi abuelo y no se que decir',
  burlas: 'en clase se han reido de mi cuando he salido a la pizarra',
  ruptura: 'mi novia y yo hemos cortado esta tarde',
  familia: 'he discutido con mi madre por la hora de volver a casa',
  amigos: 'mis amigos quedaron sin mi y me entere por una foto',
  'pedir-perdon': 'me pase con mi hermana y ahora me arrepiento',
  'decir-que-no': 'me cuesta decir que no cuando me piden los apuntes',
  gustar: 'me gusta una chica de mi clase y no se si decirselo',
  soledad: 'en el recreo no tengo con quien estar, me siento muy solo',
  nervios: 'mañana tengo un examen y estoy super nervioso',
  suspenso: 'he suspendido historia con un 3',
  estudiar: 'he estado estudiando toda la tarde y no se me queda nada',
  empezar: 'tampoco he estudiado hoy, ya mañana me pongo',
  recaer: 'he vuelto a caer en lo mismo, he roto la racha',
  habitos: 'quiero ser mas constante con mi rutina de las mañanas',
  agobio: 'estoy muy agobiada, no me da la vida con todo lo que tengo',
  vueltas: 'no paro de darle vueltas a lo que dije ayer',
  machacarse: 'todo me sale mal, soy un desastre',
  confianza: 'no me veo capaz de presentarme al equipo',
  verguenza: 'me da verguenza hablar en publico',
  compararse: 'todo el mundo parece mas feliz que yo en sus fotos',
  perfeccion: 'si no me sale perfecto no lo entrego, nunca es suficiente',
  enfado: 'que rabia, he gritado a mi hermano por una tonteria',
  dormir: 'anoche no podia dormir y hoy voy arrastrandome',
  movil: 'me he pasado la tarde en tiktok sin darme cuenta',
  'sin-ganas': 'hoy no tengo ganas de nada',
  aburrimiento: 'me aburro muchisimo todas las tardes',
  decidir: 'no se si seguir en el equipo o dejarlo',
  futuro: 'no se que hacer con mi vida cuando acabe el instituto',
  'lo-bueno': 'he aprobado mates y me han felicitado, que alegria',
}

describe('las fichas de experto', () => {
  it('cada una sale con lo que escribiría una persona, y no hay ninguna sin ejemplo', () => {
    for (const card of KNOWLEDGE_CARDS) {
      assert.ok(SAID[card.id], `falta un ejemplo de «${card.id}»`)
      const got = cardsFor(SAID[card.id]).map((c) => c.id)
      assert.ok(got.includes(card.id), `«${SAID[card.id]}» → ${got.join(', ') || 'ninguna'}`)
      assert.ok(got.length <= MAX_CARDS)
    }
    assert.equal(new Set(KNOWLEDGE_CARDS.map((c) => c.id)).size, KNOWLEDGE_CARDS.length)
  })

  it('están bien escritas: cortas, sin cifras, sin género, sin diagnósticos', () => {
    for (const { id, text } of KNOWLEDGE_CARDS) {
      assert.ok(text.length <= 420, `${id}: ${text.length}`)
      assert.doesNotMatch(text, /\d/, id)
      assert.doesNotMatch(text, /[!¡]|estudios dicen|está demostrado|cientific/i, id)
      assert.doesNotMatch(text, /depresi|trastorno|terapia|diagn|calor[ií]as|adelgaz|engord/i, id)
      assert.doesNotMatch(text, /\b(estás|estar|sentirte|quedarte) \w*(ad|id)[oa]\b/i, id)
    }
  })

  it('lo de un día cualquiera no lleva ninguna', () => {
    for (const text of ['hoy he comido paella con mis abuelos y hemos visto una peli', 'he ido al dentista por la mañana', 'hemos jugado al baloncesto y luego merienda', 'se me ha muerto el movil a media tarde', 'mi madre me ha llamado por la tarde', 'he visto una serie de detectives'])
      assert.deepEqual(cardsFor(text).map((c) => c.id), [], text)
  })

  it('con señales de riesgo, ninguna: ahí mandan las reglas de crisis', () => {
    for (const text of ['no quiero vivir, todo me sale mal', 'soy un desastre y me he vuelto a cortar', 'he discutido con mi padre y me ha pegado']) assert.deepEqual(cardsFor(text), [], text)
    assert.deepEqual(cardsFor('y que hago', 'he suspendido y me gustaria morirme'), [])
  })

  it('en el chat manda lo último que dice; si no dice de qué, lo que escribió', () => {
    assert.equal(cardsFor('es que no paro de darle vueltas', 'he suspendido historia')[0].id, 'vueltas')
    assert.equal(cardsFor('y q hago', 'he suspendido historia')[0].id, 'suspenso')
  })

  it('si al lado pasa algo malo, no se celebra', () => {
    assert.deepEqual(cardsFor('he aprobado mates pero mis amigos quedaron sin mi').map((c) => c.id), ['amigos'])
    assert.deepEqual(cardsFor('no estoy contento con el dibujo'), [])
  })
})

describe('las fichas en las instrucciones', () => {
  const persona = { nombre: 'P', edad: 16, directo: 4, areas: [], levanta: '7', acuesta: '23' }
  const rutina = { hoy: [], semana: [], racha: 0, objetivos: [], semanaObjetivos: [] }
  const night = (texto: string, extra: object = {}) => ({ task: 'night', input: { persona, rutina, diaSemana: 'lunes', texto, minutos: 5, anteriores: [], ...extra } }) as unknown as AIRequestBody
  const LONG = 'hoy he discutido con mi madre por el movil y no me ha dejado salir con los demas'

  it('la noche las lleva y sigue cabiendo en el respaldo', () => {
    const { system } = specOf(night(LONG))
    assert.match(system, /LO QUE SE SABE DE ESTO/)
    assert.match(system, /autonomía contra confianza/)
    assert.ok(system.indexOf('LO QUE SE SABE DE ESTO') < system.indexOf('HOY Y LO DE ANTES'))
    assert.ok(fitsGroq(groqSpec(night(LONG))))
    assert.ok(describeCards([...KNOWLEDGE_CARDS].sort((a, b) => b.text.length - a.text.length).slice(0, MAX_CARDS)).length < 1_400)
  })

  it('no van si escribe dos palabras, si hace poco contó algo serio o si no son de ningún tema', () => {
    for (const body of [night('he suspendido historia'), night(LONG, { delicado: 'hace 3 días' }), night('hoy he comido paella con mis abuelos y luego hemos visto una peli en casa')]) assert.doesNotMatch(specOf(body).system, /LO QUE SE SABE DE ESTO/)
  })
})
