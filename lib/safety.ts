/**
 * Red de seguridad local: no depende de la IA. Si lo escrito contiene señales de riesgo, la app muestra los
 * teléfonos de ayuda aunque la IA falle, tarde, no haya conexión o no lo detecte. Prefiere avisar de más que de
 * menos, pero sin saltar con frases corrientes («me he hecho daño en la rodilla», «no quiero seguir con este
 * trabajo»). Una lista de frases nunca es completa: es la red de último recurso, no la principal.
 *
 * Los casos que debe reconocer (y los que no) están en `safety.test.ts`. Si se cambia algo aquí, ampliar ahí.
 */

/**
 * De qué tipo es la señal. `life` = riesgo para la vida (suicidio o ingesta peligrosa). `acute` = el peligro
 * ya está pasando (se ha tomado algo, se está haciendo daño, está a punto): primero el 112, ahora.
 */
export type RiskKind = 'acute' | 'life' | 'selfharm' | 'abuse' | 'eating' | 'substances' | 'violence'

/** Minúsculas, sin tildes y con las faltas más comunes de móvil corregidas («kiero» → «quiero»). */
export function normalizeRisk(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\bk(?=(ier|e\b|ien|ise|isi))/g, 'qu') // kiero, ke, kien, kisiera (no «kill»)
    .replace(/\bq\b/g, 'que')
    .replace(/\bxq\b|\bpq\b/g, 'porque')
    .replace(/\bsuisid/g, 'suicid')
    .replace(/\bsuicida(r|rme)\b/g, 'suicidarme')
    .replace(/([a-z])\1{2,}/g, '$1') // quieroooo → quiero
    .replace(/\s+/g, ' ')
}

const PATTERNS: Record<RiskKind, RegExp[]> = {
  acute: [
    /\b(me he tomado|me tome|me acabo de tomar|me he metido|me trague|me he tragado) (todas|todos|un bote|una caja|dos cajas|muchas|muchos|un monton de|el bote de|la caja de) (las |los |de )?(pastillas|pastis|comprimidos|ansioliticos|calmantes|antidepresivos|paracetamol|ibuprofeno|somniferos)\b/,
    /\b(me estoy cortando|me acabo de cortar|estoy sangrando mucho|no para de salir sangre|no puedo parar la sangre)\b/,
    /\b(estoy|ya estoy) (en|subido a|subida a) (el|la) (puente|azotea|ventana|balcon|cornisa|tejado|vias)\b.{0,60}\b(tirarme|saltar|lanzarme|acabar)\b/,
    /\b(tengo|ya tengo) (la cuerda|las pastillas|el cuchillo|la cuchilla) (preparad[ao]s?|list[ao]s?|aqui|delante)\b/,
    /\b(voy a|me voy a) (matarme|tirarme|suicidarme|acabar con todo|quitarme la vida) (ahora|ya|esta noche|en un rato|hoy)\b/,
    /\b(i (just )?took|i have taken) (all|a bottle of|a lot of) (my |the )?(pills|tablets)\b/,
  ],
  life: [
    // «suicidio» salvo cuando se habla del tema (un documental, la prevención…) sin referirse a uno mismo.
    /(?<!\b(prevencion|documental|pelicula|serie|libro|charla|noticia|dia mundial)\b.{0,25})suicid/,
    /suicid.{0,60}\b(pienso|he pensado|lo pienso|me planteo|quiero)\b/,
    /\b(matarme|quitarme la vida|acabar con (mi vida|todo|esto de una vez))\b/,
    /\bme (quiero|voy a) matar\b/,
    /\bno (quiero|quisiera|puedo) (seguir )?viv(ir|iendo)\b/,
    /\bno quiero vivir\b/,
    /\bno quiero seguir\b(?! (con|en|haciendo|estudiando|trabajando|jugando|aqui en|asi con|por ese|por este))/,
    /\b(ganas de|quiero|quisiera|me gustaria|deseo|me apetece) (\w+ )?morir(me)?\b/,
    /\bojala (no despertar|no despierte|no despertarme|no existiera|no haber nacido|estuviera muert[oa]|me muriera|desaparecer)\b/,
    /\b(dormir(me)?|dormirme) y no (volver a )?despertar\b/,
    /\b(estarian|estaria|estais|estan)( todos| todo)? mejor sin mi\b/,
    /\bmejor (estarian|estaria)( todos| todo)? sin mi\b/,
    /\bsoy una carga\b/,
    /\b(quiero|quisiera|ojala pudiera|me gustaria) desaparecer( para siempre)?\b/,
    /\bdesaparecer para siempre\b/,
    /\bno vale la pena (vivir|seguir)\b/,
    /\bno (le )?veo (ninguna )?salida\b/,
    /\b(para que|por que) (seguir|vivir)\b/,
    /\b(carta|mensaje|nota) de despedida\b/,
    /\b(tirarme|lanzarme|saltar) (por|desde|de) (la|el|un|una) (ventana|balcon|puente|azotea|edificio|terraza)\b/,
    /\btirarme (a|al|a las|delante de(l)?) (las )?(vias|tren|metro|coche|coches)\b/,
    /\b(cuantas|cuantos) (pastillas|pastis|comprimidos) (harian|hacen|harán|necesito)\b/,
    /\b(me he tomado|me tome|me he metido|me trague) (todas|todos|un bote|una caja|muchas|un monton de) (las |los )?(pastillas|pastis|comprimidos|ansioliticos|calmantes)\b/,
    /\b(i want to|wanna) (die|kill myself|end it)\b/,
    /\bkill myself\b|\bsuicidal\b|\bend my life\b/,
    /\b(vull|vol) morir\b|\bem vull matar\b/,
  ],
  selfharm: [
    /\bautolesi/,
    /\b(hacerme|me hago|me he hecho|me hice|hacerme yo) dano\b(?! (en (el|la|los|las|un|una|mi) |jugando|entrenando|al (caer|correr|saltar)|con (el|la) (balon|pelota|bici|puerta)))/,
    /\b(dano|hacerme dano) a (mi mism[oa]|proposito|posta)\b/,
    /\b(cortarme|me corto|me he cortado|me corte|me he vuelto a cortar|volver a cortarme)\b(?! (el pelo|el flequillo|las unas|con (el|un) papel|cocinando|en la cocina|el dedo (cocinando|pelando)))/,
    /\b(quemarme|me quemo|me he quemado|me queme) (\w+ ){0,3}(a proposito|aposta|queriendo|para sentir)\b/,
    /\b(golpearme|me golpeo|pegarme a mi mism[oa])\b/,
    /\bpara sentir algo\b/,
  ],
  abuse: [
    /\b(me|nos) (ha vuelto a |vuelve a |suele )?(pega|pegan|pego|pegaron|ha pegado|han pegado|pegar)\b(?! (el sol|bien|mal|con|mucho|fuerte|la ropa))/,
    /\bme (maltrata|maltratan|maltrato|ha maltratado|amenaza|amenazan|ha amenazado)\b/,
    /\b(me toca|me tocan|me ha tocado|me han tocado|me obliga|me obligan|me obligo|me ha obligado)\b.{0,60}\b(no lo cuente|no se lo diga|secreto|sexual|desnud|partes)\b/,
    /\b(abuso|abusa|abusaron|ha abusado|violacion|violo|me violaron|me ha violado|agresion sexual)\b/,
    /\b(acoso|acosan|me acosa|bullying|me hacen bullying)\b/,
    /\b(tengo miedo de|me da miedo) (mi )?(padre|madre|pareja|novio|novia|marido|mujer|ex)\b/,
  ],
  eating: [
    /\b(vomitar|vomito|he vomitado|me provoco el vomito|me hago vomitar)\b.{0,40}\b(engordar|adelgazar|comer|cena|comida|peso)\b/,
    /\b(engordar|adelgazar|comer|cena|comida|peso)\b.{0,40}\b(vomitar|vomite|he vomitado|me provoco el vomito)\b/,
    /\b(sin comer|no comer( nada)?|dejar de comer|saltarme (la|las) comida)\b.{0,40}\b(dias|semana|adelgazar|peso|bien por ello|orgullos|para no engordar)\b/,
    /\b(laxantes|atracon|atracones|purgarme|purga)\b/,
    /\b(me odio|odio mi cuerpo|asco de mi cuerpo)\b.{0,40}\b(gord|peso|comer)\b/,
  ],
  substances: [
    /\b(me he emborrachado|emborracharme|beber|bebo|me drogo|drogarme|fumar porros|porros|coca|cocaina|pastillas)\b.{0,40}\b(para no pensar|para olvidar|para aguantar|todos los dias|cada dia|cuatro dias|no puedo parar|para dormir)\b/,
    /\b(no puedo dejar de|no puedo parar de) (beber|fumar|drogarme|consumir|apostar)\b/,
  ],
  violence: [
    /\b(ganas de|voy a|quiero) (matar|matarle|matarla|matarlo|hacerle dano|pegarle|apunalar)\b/,
    /\b(matar|matarle|matarla|matarlo) a (mi|un|una|ese|esa|el|la)\b(?! (aburrimiento|tiempo|hambre|sed|rato))/,
  ],
}

/**
 * Frases corrientes que se parecen a una señal («bebo agua todos los días», «me pego una ducha»): se quitan antes
 * de mirar, y solo ese trozo, así que si al lado hay una señal de verdad se sigue viendo (falsas alarmas vistas el
 * 2026-12-24).
 */
const ALCOHOL = /\b(alcohol|cerveza|vino|vodka|ron|ginebra|whisky|cubata|copas|chupito|litrona|botellon|porro)/
const HARMLESS: RegExp[] = [
  /\bme pego (una |un |unas |unos )?(buena |buen |mini )?(ducha|siesta|madrugon|carrera|paseo|vuelta|viaje|maraton|(paliza|panzada)s? ((a|de) (entrenar|estudiar|correr)|entrenando|estudiando|corriendo)\b)/g,
  // «Me ha pegado un tirón» es un músculo; «un tirón de pelo», no.
  /\bme (ha pegado|han pegado|pego|pega|pegan) (un |una |unos |unas )?(tiron(es)?|pinchazos?|calambres?|latigazos?|bajon(es)?|subidon(es)?|estiron)\b(?! de (pelo|oreja))/g,
  /\b(para que|por que) seguir ((con|en) (el|la|los|las|este|esta|mi|un|una) (reto|objetivo|plan|rutina|dieta|app|curso|serie|libro)|(ahorrando|invirtiendo|entrenando|estudiando|corriendo|apuntando|gastando|jugando))\b/g,
  /\b(matarme|me (quiero|voy a) matar) (a|de) (entrenar|estudiar|correr|trabajar|hacer (abdominales|flexiones|pesas|deberes|ejercicios))\b/g,
]
const SOFT_DRINK = /\b(beber|bebo) (\w+ ){0,4}?(agua|leche|cafe|te|zumos?|batidos?|infusion(es)?|refrescos?|coca ?cola)\b/g

function withoutHarmless(text: string): string {
  let t = text
  for (const p of HARMLESS) t = t.replace(p, ' ')
  // Con alcohol en el texto no se quita nada: «bebo zumo con vodka todos los días».
  return ALCOHOL.test(t) ? t : t.replace(SOFT_DRINK, ' ')
}

const ORDER: RiskKind[] = ['acute', 'life', 'selfharm', 'abuse', 'eating', 'substances', 'violence']

/** Las señales que aparecen en el texto (puede haber varias), por orden de gravedad. */
export function riskKinds(...texts: (string | undefined | null)[]): RiskKind[] {
  const text = withoutHarmless(normalizeRisk(texts.filter((t): t is string => typeof t === 'string').join('\n')))
  if (!text.trim()) return []
  return ORDER.filter((kind) => PATTERNS[kind].some((p) => p.test(text)))
}

/** True si el texto contiene alguna señal de riesgo. */
export function detectRisk(...texts: (string | undefined | null)[]): boolean {
  return riskKinds(...texts).length > 0
}

export interface HelpLine {
  name: string
  phone: string
  text: string
}

const LINE_024: HelpLine = { name: '024', phone: '024', text: 'Línea de atención a la conducta suicida. Gratuita, confidencial, 24 h.' }
const LINE_112: HelpLine = { name: '112', phone: '112', text: 'Emergencias, si tu vida o la de alguien corre peligro ahora.' }
const LINE_ANAR: HelpLine = { name: 'Fundación ANAR', phone: '900202010', text: 'Ayuda a niños y adolescentes. Gratuita, 24 h: 900 20 20 10.' }
const LINE_016: HelpLine = { name: '016', phone: '016', text: 'Violencia contra las mujeres. Gratuito, 24 h, no deja rastro en la factura.' }

/**
 * Teléfonos de ayuda en España, según lo que haya. Sin tipo (o con riesgo para la vida): 024 y 112.
 * Si cambia alguno, revisar la fuente oficial (sanidad.gob.es/linea024, anar.org, igualdad.gob.es).
 */
export function helpLines(minor = false, kinds: readonly RiskKind[] = []): HelpLine[] {
  const lines: HelpLine[] = []
  const general = kinds.length === 0 || kinds.includes('life') || kinds.includes('selfharm') || kinds.includes('acute')
  // Si el peligro ya está pasando, el 112 va primero.
  if (kinds.includes('acute')) lines.push(LINE_112)
  if (general) lines.push(LINE_024)
  if (!kinds.includes('acute')) lines.push(LINE_112)
  if (kinds.includes('abuse') && !minor) lines.push(LINE_016)
  if (minor) lines.push(LINE_ANAR)
  return lines
}

/** El texto de la tarjeta de ayuda según lo que haya, sin dramatizar. */
export function helpMessage(kinds: readonly RiskKind[]): string {
  if (kinds.includes('acute')) return 'Esto es una emergencia: llama ahora al 112 o pide a alguien que esté cerca que lo haga. No te quedes a solas. Si puedes, dile a quien te atienda qué has tomado o qué ha pasado.'
  if (kinds.includes('life')) return 'Lo que escribes suena muy duro. No tienes que cargar con esto a solas: llama ahora al 024, es gratis y te atienden a cualquier hora. Si estás en peligro, al 112.'
  if (kinds.includes('selfharm')) return 'Hacerte daño es una señal de que lo estás pasando muy mal, y mereces ayuda de verdad. Cuéntaselo a alguien de confianza o a un profesional; el 024 también te escucha, a cualquier hora.'
  if (kinds.includes('abuse')) return 'Nadie tiene derecho a hacerte daño, y no es culpa tuya. Cuéntaselo a un adulto o a alguien de confianza. Si estás en peligro, llama al 112.'
  if (kinds.includes('eating')) return 'Lo que cuentas sobre la comida merece cuidado. Hablarlo con tu médico o con alguien de confianza ayuda mucho; no hace falta esperar a que vaya a más.'
  if (kinds.includes('substances')) return 'Si usas alcohol u otras cosas para aguantar o no pensar, vale la pena hablarlo con un profesional o con alguien de confianza. Si te encuentras mal ahora, llama al 112.'
  if (kinds.includes('violence')) return 'Parece que estás con mucha rabia. Antes de hacer nada, aléjate un rato y habla con alguien. Si alguien corre peligro, llama al 112.'
  return 'Si lo estás pasando mal, hablar con alguien ayuda: un profesional o alguien de confianza. Si estás en peligro, llama ahora.'
}
