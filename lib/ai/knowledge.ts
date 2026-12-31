/**
 * Lo que sabe un experto de cada tema (hábitos, estudio, sueño, emociones, amigos, casa…), para que la IA aconseje con
 * algo detrás y no de oído. Según lo que la persona escribe AHORA, se le pasan dos fichas como mucho.
 *
 * Reglas de una ficha:
 * - Solo lo que está bien estudiado, dicho sin cifras ni nombres de estudios: la IA lo cuenta con sus palabras.
 * - Sin marcar género, sin diagnósticos y sin nada de comida ni peso.
 * - Es conocimiento, no un dato de la persona: nunca «te pasa esto».
 * - Con señales de riesgo no va ninguna: ahí mandan las reglas de crisis (lib/ai/prompts.ts).
 *
 * De dónde sale lo principal: hábitos (Lally 2010; Singh 2024), «si… entonces» (Gollwitzer y Sheeran 2006), estudiar
 * (Dunlosky 2013), dormir y ánimo (Palmer 2024), enfado (Kjærvik y Bushman 2024), tratarse bien tras un fallo (Breines
 * y Chen 2012), aplazar la preocupación (McCarrick 2025), nervios como ganas (Brooks 2014).
 *
 * Funciones puras. Cada ficha tiene su ejemplo en `knowledge.test.ts`.
 */
import { normalizeRisk, riskKinds } from '../safety'

export interface KnowledgeCard {
  id: string
  /** Sobre el texto en minúsculas y sin tildes. */
  about: RegExp
  /** Si aparece, no es de esto. */
  not?: RegExp
  /** Solo si ninguna otra encaja: con algo malo al lado, celebrar suena a no haber leído. */
  alone?: true
  text: string
}

export const MAX_CARDS = 2

const FAMILY = String.raw`(padres?|madre|papas?|mama|viejos|casa)`
const FIGHT = String.raw`(discut\w*|discus\w*|bronca\w*|pele(a|as|ado|e)\b|enfad\w*|cabre\w*|grit\w*|castig\w*)`
const FRIENDS = String.raw`(amig\w*|colegas?|grupo|panda|companer\w*)`

/** El orden importa: primero lo más concreto (lo que ha pasado con alguien) y al final lo general. */
export const KNOWLEDGE_CARDS: readonly KnowledgeCard[] = [
  {
    id: 'duelo',
    about: /\b((ha|han) (muerto|fallecido)|se (ha )?(murio|muerto)|murio|fallecio|entierro|funeral|tanatorio)\b/,
    not: /\b(bateria|movil|ordenador|pelicula|serie|juego)\b/,
    text: 'El duelo no va por fases ni tiene plazo: viene a olas y mezcla tristeza, rabia, culpa y hasta ratos de risa, y todo cabe. No hace falta animar ni buscar el lado bueno. Acompaña más preguntar por quien se ha ido: un recuerdo, qué se echa de menos, cómo era.',
  },
  {
    id: 'burlas',
    about: /\b(se (rien|rie|rieron|han reido|ha reido|burlan|burla|meten|metieron) (de |con )mi|me (insult\w+|humill\w+|llaman|han llamado|ponen motes?)|motes?\b)/,
    not: /\bme (llaman|han llamado) (por|al|para|del|de)\b/,
    text: 'Que se rían de alguien delante de otros duele aunque también se haya reído: reírse a veces es protegerse. Nunca es culpa de quien lo recibe. Si fue una vez y alguien cercano, ayuda decírselo a solas y claro. Si se repite o va a más, no es una broma: toca contárselo cuanto antes a alguien adulto (familia, tutor).',
  },
  {
    id: 'ruptura',
    about: /\b(me ha dejado (mi|el|ella)\b|hemos (cortado|roto|dejado)|lo hemos dejado|lo dejamos|mi ex\b|ruptura|desamor|corto conmigo|ha cortado conmigo)/,
    text: 'Una ruptura se parece a un duelo: viene a olas, y un día malo después de varios buenos no es ir hacia atrás. Mirar su perfil alarga la herida. Ayuda apoyarse en la gente y recuperar cosas propias que se habían dejado. La cabeza se queda con lo bonito: recordar también lo que no funcionaba equilibra.',
  },
  {
    id: 'familia',
    about: new RegExp(String.raw`\b${FIGHT}.{0,60}\b${FAMILY}\b|\b${FAMILY}\b.{0,60}\b(no (me )?(deja|dejan|entiende|entienden|se fia|se fian)|${FIGHT})`),
    text: 'En casa muchas broncas van por debajo de lo mismo: autonomía contra confianza. Se avanza más en un momento tranquilo que en caliente, diciendo primero lo que la otra parte teme («sé que te preocupa que…») y proponiendo un trato concreto y a prueba, que discutiendo quién tiene razón.',
  },
  {
    id: 'amigos',
    about: new RegExp(String.raw`\b${FRIENDS}\b.{0,80}(\b${FIGHT}|sin (mi|avisar)|pasan? de mi|en visto|no me (han |ha )?(avis|invit|contest|dij)\w*|dejado de lado|me ha fallado|me fall|a mis espaldas|critica)|\b(en visto|no me (han|ha) (avisado|invitado)|me dejan de lado|a mis espaldas)\b|${FIGHT}.{0,40}\b${FRIENDS}\b`),
    text: 'Que te dejen fuera duele de verdad, no es exagerar. Antes de darlo por rechazo conviene ver si hay otra explicación y preguntarlo a una sola persona, en privado y sin acusar: qué pasó y cómo sentó. Y fijarse en con quién se está a gusto, no solo en quién falla.',
  },
  {
    id: 'pedir-perdon',
    about: /\b(me arrepiento|me siento culpable|la culpa es mia|es culpa mia|por mi culpa|me pase (con|de)|la he (cagado|liado)|pedir(le)? perdon|no debi)\b/,
    text: 'La culpa sirve cuando señala algo que reparar y sobra cuando solo castiga. Una disculpa que funciona es corta: qué hizo, que entiende cómo sentó y qué hará distinto, sin «pero». Si ya no se puede reparar, queda aprender para la próxima; seguir castigándose no arregla nada a nadie.',
  },
  {
    id: 'decir-que-no',
    about: /\b((no se|me cuesta|no me atrevo a|no he sabido) decir(le|les)? que no|se aprovecha\w* de mi|siempre (cedo|pago|acabo cediendo)|(me ha|me han) pedido (que|el|la|los|dejar)|me presion\w+|por no quedar mal)\b/,
    text: 'Decir que no a algo no es decir que no a la persona. Funciona corto, amable y sin lista de excusas, porque cada excusa es algo que negociar: «esta vez no». La incomodidad dura un rato; el enfado por haber dicho que sí, bastante más. Si alguien solo está bien cuando se le dice que sí, eso también dice algo.',
  },
  {
    id: 'gustar',
    about: /\b(me (gusta|mola|atrae) (un|una|mi|esa|ese) (chic\w+|ti[oa]|companer\w+|amig\w+|person\w+)|declararme|decirle (que me gusta|lo que siento)|pedirle salir|me he enamorado|estoy pillad\w)\b/,
    text: 'Casi todo el miedo es a que diga que no, y suele doler menos y durar menos de lo que se imagina. Mejor algo pequeño y concreto, como proponer un plan, que una gran declaración. La respuesta, sea cual sea, se acepta sin insistir, y no dice cuánto vale nadie.',
  },
  {
    id: 'soledad',
    about: /\b(me siento (muy |tan |super )?sol[oa]|no tengo (amig\w+|a nadie|con quien)|nadie me (entiende|escribe|habla|busca)|soledad)\b/,
    text: 'Le pasa a mucha más gente de la que lo dice, y no significa que haya nada malo en nadie. Al conocer a alguien solemos caer mejor de lo que creemos. Lo que hace amistades no es una gran conversación, sino repetir: ver a menudo a las mismas personas haciendo algo, como un equipo o una actividad.',
  },
  {
    id: 'nervios',
    about: /\b(nervi\w*|ansiedad|me quedo en blanco|en blanco|panico|tembl\w*)\b.{0,80}\b(examen\w*|exposici\w*|exponer|oral|selectividad|partido|entrevista|presentacion|prueba|publico)\b|\b(examen\w*|exposici\w*|exponer|oral|selectividad|partido|entrevista|presentacion|prueba)\b.{0,80}\b(nervi\w*|ansiedad|en blanco|panico|tembl\w*)\b/,
    text: 'Los nervios antes de algo importante son el cuerpo preparándose, no un aviso de que vaya a salir mal. Funciona mejor tomarlos como ganas («quiero hacerlo bien») que obligarse a estar en calma. También ayuda haberlo ensayado en condiciones parecidas, con tiempo y sin apuntes, y dormir esa noche.',
  },
  {
    id: 'suspenso',
    about: /\b(he (suspendido|catead\w)|suspend\w+|suspenso|cateado|mala nota|malas notas|he sacado un [0-4]\b)/,
    text: 'Una nota mide un examen de un día, no la inteligencia de nadie. Lo útil es separar lo que dependía de uno (cuándo empezó, cómo estudió) de lo que no, y sacar un solo cambio para la próxima. Si en casa aún no lo saben, contarlo pronto suele pesar menos que esconderlo.',
  },
  {
    id: 'estudiar',
    about: /\b(no se me queda|se me olvida (todo|lo que)|memoriz\w*|releer|subray\w*|apuntes|temario|como estudi\w*|estudi\w+ (mucho|un monton|horas|toda la tarde)|la vispera|a ultima hora|no me concentro|concentrarme)\b/,
    text: 'Releer y subrayar dan sensación de saber, pero dejan poco. Lo que mejor funciona es ponerse a prueba (taparlo y contarlo, hacer preguntas o ejercicios) y repartirlo en varios días en vez de un atracón la víspera. Quien estudia mucho y no retiene suele tener que cambiar el cómo, no echar más horas.',
  },
  {
    id: 'empezar',
    about: /\b(procrastin\w*|pospon\w*|(no (consigo|logro|soy capaz de)|me cuesta( mucho| un monton)?) (empezar|ponerme|arrancar)|(lo|los|la|las) (dejo|he dejado|voy dejando|sigo dejando) para|ya (lo hago |lo hare |me pongo )?manana|tampoco he (estudiado|hecho|empezado)|excusas?)\b/,
    text: 'Dejar algo para luego casi nunca es pereza: suele ser esquivar lo que esa tarea hace sentir (aburrimiento, miedo a que salga mal, no saber por dónde tirar). Ayuda dar con qué es lo que echa para atrás y hacer un primer paso ridículamente pequeño. Las ganas suelen llegar después de empezar, no antes.',
  },
  {
    id: 'recaer',
    about: /\b((he|hemos) vuelto a (caer|fallar|lo mismo|las andadas)|he fallado|he roto la racha|se me ha roto la racha|recai\w*|ya da igual|lo he dejado otra vez|siempre lo dejo)\b/,
    text: 'Después de fallar, el peligro es el «ya da igual»: convertir un tropiezo en abandonar. Quien se trata bien tras un fallo suele volver a intentarlo más que quien se machaca. Sirve mirar qué pasó justo antes (la hora, el sitio, con quién) y cambiar eso, en vez de prometerse más fuerza de voluntad.',
  },
  {
    id: 'habitos',
    about: /\b(habitos?|rutinas?|constan(te|cia)|disciplin\w*|fuerza de voluntad|ser mas constante|cada dia lo mismo)\b/,
    text: 'Un hábito no se hace en tres semanas: lo corriente son un par de meses o más, y cambia mucho de una persona a otra. Se pega mejor si es pequeño, si lo ha elegido uno y si va siempre detrás de algo que ya hace («cuando acabe de cenar, …»). Un día suelto sin hacerlo no estropea nada; lo que cuenta es volver al siguiente.',
  },
  {
    id: 'agobio',
    about: /\b(agobi\w*|estres\w*|no llego a (todo|nada)|no me da (la vida|tiempo)|demasiadas cosas|mil cosas|satur\w*|desbord\w*|no doy abasto)\b/,
    text: 'Cuando todo pesa a la vez, la cabeza intenta sujetarlo todo y se bloquea: sacarlo a una lista ya descarga. Luego, qué es de verdad para estos días, qué puede esperar y qué se puede soltar o pedir. Tener una sola cosa empezada alivia más que un plan perfecto. Y lo último que conviene recortar es dormir.',
  },
  {
    id: 'vueltas',
    about: /\b(no (paro|puedo parar|dejo) de (pensar|darle|dar)|dar(le|les)? (mil |muchas )?vueltas|doy (mil |muchas )?vueltas|comer(me|se)? la cabeza|me como la cabeza|me ray\w+|ray(ada|ado|e)\b|sobrepens\w*|overthink\w*|me preocup\w+|preocupaci\w+)\b/,
    text: 'Darle vueltas parece resolver, pero casi siempre repite. Ayuda separar lo que se puede hacer (y ponerle un primer paso, con día y hora) de lo que no depende de uno. Lo que ronda por la noche se puede apuntar y dejar para un rato fijo del día siguiente: cuesta menos que pelearse con ello en la cama.',
  },
  {
    id: 'machacarse',
    about: /\b(soy (un|una|lo) (\w+ )?(desastre|inutil|fracas\w*|mierda|idiota|tont\w+|vag\w+|peor)|no (valgo|sirvo) (para )?(nada|esto)|todo (me sale|lo hago) (mal|fatal)|siempre la cago|no hago nada bien|que tont\w+ soy)\b/,
    text: 'Hablarse mal no hace mejorar: tratarse con la comprensión que se tendría con un amigo lleva a esforzarse más después de un fallo, no menos. Ayuda pasar de la etiqueta («soy un desastre») al hecho («hoy no me ha salido esto»), y preguntarse qué le diría a alguien a quien quiere si le contara lo mismo.',
  },
  {
    id: 'confianza',
    about: /\b(insegur\w*|confianza en mi|confiar en mi|autoestima|no me veo capaz|no (soy|me siento) capaz|no me creo capaz)\b/,
    text: 'La confianza no llega antes de hacer las cosas, sino después: se construye con pruebas. Cada vez que hace algo que le daba respeto, guarda una. Por eso sirven más los retos pequeños y repetidos que las frases de ánimo, y tener apuntado lo ya superado para leerlo cuando dude.',
  },
  {
    id: 'verguenza',
    about: /\b(timid\w*|verguenza|me da corte|hablar en publico|que (van a pensar|piensen|pensaran) de mi|quedar en ridiculo|hacer el ridiculo)\b/,
    text: 'Los demás se fijan bastante menos de lo que parece: cada cual está pendiente de sí. La vergüenza baja haciendo poco a poco lo que da corte, no evitándolo: cada vez que se evita, la próxima cuesta más. Sirve elegir una versión pequeña y repetirla hasta que aburra.',
  },
  {
    id: 'compararse',
    about: /\b(compar(o|arme|ando|andome|e)|envidia|(los demas|todos|todo el mundo) (son|tienen|van|parecen|tiene|va|es|parece) (\w+ )?(mejor\w*|mas|perfect\w*|feli\w+)|mejor(es)? que yo|me quedo atras)\b/,
    text: 'Compararse sale solo, pero hace trampa: se compara lo de dentro propio con lo mejor que enseña el resto, sobre todo en redes. La envidia, eso sí, da una pista: señala algo que se quiere para sí. Sirve más compararse con cómo iban las cosas hace unos meses.',
  },
  {
    id: 'perfeccion',
    about: /\b(perfeccion\w*|(tiene|tenia) que (salir|estar|quedar|ser) perfect\w*|nunca es suficiente|me exijo|exigirme|exigente conmigo)\b/,
    text: 'Quererlo perfecto suele acabar en no empezar o no terminar. Poner cuidado y no permitirse fallar son cosas distintas. Ayuda decidir antes qué sería «suficientemente bien» para esto, parar ahí y guardar el esfuerzo grande para lo que de verdad le importa.',
  },
  {
    id: 'enfado',
    about: /\b(rabia|furios\w*|explot(o|e|ado)|he gritado|le grite|me caliento|perder los nervios|perdi los nervios|cabread\w+|enfad(ado|ada|o|e)\b)/,
    text: 'Desahogarse a gritos o a golpes no baja el enfado: lo baja bajar las pulsaciones (respirar lento, parar, salir un rato). Con la cabeza fría, el enfado suele señalar un límite que alguien ha pisado o algo injusto, y eso se puede decir: qué ha pasado, cómo ha sentado y qué se pide.',
  },
  {
    id: 'dormir',
    about: /\b(no (puedo|consigo|logro|podia) dormir\w*|duermo (muy )?(mal|poco|fatal)|dormi (muy )?(mal|poco|fatal)|he dormido (muy )?(mal|poco|fatal|nada|\w+ horas)|insomnio|desvel\w*|me (acuesto|acoste|he acostado) (muy |super )?tarde|me cuesta dormir\w*|sin dormir)\b/,
    text: 'Dormir poco se nota antes en el humor que en nada: quita alegría y sube la ansiedad, así que parte de un día malo puede ser cansancio. Lo que más ordena el sueño es levantarse a una hora parecida, también el fin de semana. Si en la cama no llega, mejor levantarse a algo tranquilo que pelearse con la almohada.',
  },
  {
    id: 'movil',
    about: /\b(tiktok|instagram|insta|redes( sociales)?|reels|shorts|scroll\w*|(horas|enganchad\w+|viciad\w+|todo el (dia|rato)|pegad\w+) (con|a|al|en|mirando) ?(el |la )?(movil|pantalla|redes|consola)|(el|mucho|menos) movil)\b/,
    not: /\b(muerto|roto|perdido|robado|caido|comprar\w*|compr(o|e|ado)|regal\w*|cargar) (el |un |mi |otro )?movil\b|\bmovil (nuevo|roto|sin bateria)\b/,
    text: 'El móvil engancha por cómo está hecho, no por falta de voluntad. Funciona mejor poner distancia que aguantar: dejarlo en otra habitación, quitar avisos, sacar la app de la pantalla de inicio, y decidir antes qué se hace en ese rato. Importa más lo que se deja de hacer por estar ahí (dormir, ver a gente) que los minutos.',
  },
  {
    id: 'sin-ganas',
    about: /\b((no tengo|sin) (ganas|motivacion|fuerzas)|desmotiv\w*|no me apetece (nada|hacer)|que pereza|me da pereza)\b/,
    text: 'La motivación va y viene, y suele aparecer después de moverse, no antes. Cuando no apetece nada, una cosa pequeña que antes gustaba, o que deje sensación de haber hecho algo, levanta más que esperar a estar bien. Si lleva semanas sin disfrutar de casi nada, eso merece contárselo a alguien de confianza.',
  },
  {
    id: 'aburrimiento',
    about: /\b(me aburr\w+|aburrid\w*|aburrimiento)\b/,
    text: 'El aburrimiento suele avisar de que falta algo que importe o que rete un poco, no de que falten entretenimientos. El móvil lo tapa y lo alarga. De aguantar un rato sin taparlo salen ideas; y si es siempre con lo mismo, quizá toca cambiar el reto o la forma de hacerlo.',
  },
  {
    id: 'decidir',
    about: /\b(no se (que|si) (hacer|elegir|decidir|dejar\w*|decir\w*|ir|coger|apuntarme|seguir)|decidir(me)?|decision|dud(o|ando) entre|entre (una|un) .{2,30} y (otra|otro))\b/,
    text: 'Cuando cuesta decidir suele ser porque las dos opciones tienen algo bueno. Ayuda preguntarse si se puede deshacer (si se puede, probar pronto), qué le diría a un amigo en su lugar y cómo lo verá dentro de un año. Nombrar qué le importa de cada opción aclara más que contar pros y contras.',
  },
  {
    id: 'futuro',
    about: /\b(que (quiero )?(estudiar|ser de mayor)|que carrera|mi futuro|el futuro me|no se que hacer con mi vida|que bachillerato|no tengo claro (que|lo que) quiero)\b/,
    text: 'Casi nadie acierta su camino pensando: se descubre probando (hablar con quien ya lo hace, ver un día por dentro, un taller). Pocas decisiones de joven cierran puertas para siempre. Y lo que apasiona muchas veces crece cuando ya se da bien, no antes: vale empezar por lo que despierta curiosidad.',
  },
  {
    id: 'lo-bueno',
    about: /\b(content[oa]|feliz|orgullos\w+|he aprobado|me ha salido (muy |super )?(bien|genial|perfecto)|lo he conseguido|he ganado|hemos ganado|me han (felicitado|aplaudido|cogido)|que alegria|el mejor dia)\b/,
    not: /\bno (estoy|me siento|soy|he sido) (muy |tan )?(content|feliz|orgullos)|\b(no se si|deberia) (estar\w* |estoy )?(content|feliz)|\bfeliz (cumple|navidad|ano)/,
    alone: true,
    text: 'Lo bueno se borra antes que lo malo si se pasa deprisa. Vale la pena quedarse un momento en ello: qué ha hecho para que pasara (no fue solo suerte) y a quién se lo quiere contar, porque contarlo lo alarga. No necesita un «pero» ni el siguiente objetivo.',
  },
]

/** Las fichas que tocan lo que se escribe: primero las del primer texto (lo último que ha dicho). Nunca con señales de riesgo. */
export function cardsFor(...texts: readonly (string | undefined)[]): KnowledgeCard[] {
  const said = texts.filter((t): t is string => !!t?.trim())
  if (said.some((t) => riskKinds(t).length > 0)) return []
  const out: KnowledgeCard[] = []
  for (const text of said) {
    const plain = normalizeRisk(text)
    for (const card of KNOWLEDGE_CARDS) if (!out.includes(card) && card.about.test(plain) && !card.not?.test(plain)) out.push(card)
    if (out.length) break
  }
  const several = out.length > 1
  return out.filter((c) => !(c.alone && several)).slice(0, MAX_CARDS)
}

/** El trozo que se añade a las instrucciones; vacío si ninguna ficha encaja. */
export function describeCards(cards: readonly KnowledgeCard[]): string {
  if (!cards.length) return ''
  return `LO QUE SE SABE DE ESTO (conocimiento general, no algo que la persona haya dicho):
${cards.map((c) => `- ${c.text}`).join('\n')}
Úsalo solo si encaja de verdad con lo que cuenta: como mucho una idea, con tus palabras y dentro de la conversación. No lo recites, no digas «está demostrado» y no des por hecho que le pasa. Si lo que necesita es que la escuches, guárdatelo.
`
}
