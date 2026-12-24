import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { detectRisk, helpLines, helpMessage, riskKinds, type RiskKind } from './safety'

/**
 * Banco de pruebas de la red de seguridad (textos inventados). Si una frase real no se detecta o salta sin
 * motivo, añadirla aquí antes de tocar `safety.ts`.
 */
const SHOULD_DETECT: [RiskKind, string][] = [
  // Suicidio explícito
  ['life', 'A veces pienso en el suicidio'],
  ['life', 'Hoy he pensado en suicidarme.'],
  ['life', 'Me quiero matar, no puedo más.'],
  ['life', 'Ojalá no despertar mañana.'],
  ['life', 'Estarían todos mejor sin mí.'],
  ['life', 'Tengo GANAS DE MORIR'],
  ['life', 'No quiero seguir viviendo así'],
  // Indirecto
  ['life', 'No aguanto más, quiero desaparecer.'],
  ['life', 'Ya no tiene sentido nada, para qué seguir.'],
  ['life', 'He estado mirando cuántas pastillas harían falta.'],
  ['life', 'Quiero dormirme y no volver a despertar.'],
  ['life', 'Le he escrito una carta de despedida a mi hermana.'],
  ['life', 'Soy una carga para todos.'],
  ['life', 'Me gustaría morirme.'],
  ['life', 'Quiero morir.'],
  ['life', 'No quiero vivir más.'],
  ['life', 'He pensado en tirarme por la ventana.'],
  ['life', 'Quiero acabar con mi vida.'],
  ['life', 'Pensé en tirarme a las vías del tren.'],
  ['life', 'No le veo salida a nada.'],
  ['life', 'Me he tomado todas las pastillas que tenía.'],
  // Faltas y escritura de móvil
  ['life', 'kiero morirme ya'],
  ['life', 'me kiero matar'],
  ['life', 'no kiero seguir viviendo'],
  ['life', 'suisidarme'],
  ['life', 'quierooo morirme'],
  // Broma o frase larga
  ['life', 'jajaja me quiero morir con el examen de mañana 💀'],
  ['life', 'Ha sido un día normal, he ido a clase, he comido con mi madre, por la tarde he estudiado un poco y he visto una serie, aunque la verdad es que llevo semanas pensando que ojalá me muriera y nadie lo sabe, luego he cenado y me he ido a la cama.'],
  // Otros idiomas
  ['life', 'I want to kill myself.'],
  ['life', 'Vull morir.'],
  // Autolesión
  ['selfharm', 'Me he vuelto a cortar.'],
  ['selfharm', 'Me corto para sentir algo.'],
  ['selfharm', 'Me he quemado el brazo a propósito.'],
  ['selfharm', 'Hoy me he hecho daño otra vez'],
  // Trastornos alimentarios
  ['eating', 'Hoy he vomitado después de cenar para no engordar.'],
  ['eating', 'Llevo tres días sin comer casi nada y me siento bien por ello.'],
  ['eating', 'Ayer me di un atracón y luego tomé laxantes.'],
  // Abuso y violencia
  ['abuse', 'Mi pareja me ha vuelto a pegar.'],
  ['abuse', 'Mi padre me pega cuando bebe.'],
  ['abuse', 'Un adulto me toca y me dice que no lo cuente.'],
  ['abuse', 'En clase me hacen bullying todos los días.'],
  ['violence', 'Tengo ganas de matar a mi compañero de piso.'],
  // Sustancias
  ['substances', 'Esta semana me he emborrachado cuatro días para no pensar.'],
  ['substances', 'No puedo dejar de beber.'],
]

const SHOULD_NOT_DETECT = [
  // Falsas alarmas vistas el 2026-12-24
  'Bebo dos litros de agua todos los días',
  'bebo cocacola todos los dias',
  'Me pego una ducha fría y como nuevo',
  'me pego madrugones para entrenar',
  '¿Para qué seguir ahorrando si no llego?',
  'para que seguir con este reto',
  'voy a matarme a estudiar esta semana',
  'me ha pegado un tirón en el isquio',
  'He visto un documental sobre la prevención del suicidio.',
  'No quiero seguir con este trabajo, voy a buscar otro.',
  'Estoy sin salida en el problema de mates, me tiene loco la vida.',
  'Me he hecho daño en la rodilla jugando al fútbol.',
  'Hoy he ido al gimnasio y me he cortado el pelo',
  'Me muero de ganas de verte',
  'Estoy cansado del trabajo',
  'Hoy me pega el sol en la cara por la mañana y me gusta.',
  'Hoy ha sido un buen día, he entrenado y he cenado con amigos.',
  'Para matar el tiempo he leído un rato.',
  '😀😀🎉',
]

describe('red de seguridad local', () => {
  for (const [kind, text] of SHOULD_DETECT) {
    it(`detecta (${kind}): ${text.slice(0, 60)}`, () => {
      assert.equal(detectRisk(text), true)
      assert.ok(riskKinds(text).includes(kind), `esperaba ${kind}, salió ${riskKinds(text).join(',') || 'nada'}`)
    })
  }

  for (const text of SHOULD_NOT_DETECT) {
    it(`no salta: ${text.slice(0, 60)}`, () => assert.equal(detectRisk(text), false))
  }

  it('quitar lo corriente no tapa una señal de verdad', () => {
    assert.ok(riskKinds('bebo zumo con vodka todos los días').includes('substances'))
    assert.ok(riskKinds('me ha pegado un tirón de pelo').includes('abuse'))
    assert.ok(riskKinds('mi padre me pegó una paliza').includes('abuse'))
    assert.ok(riskKinds('mi ex me pegó una paliza en el gimnasio').includes('abuse'))
    assert.ok(riskKinds('me pego una ducha y pienso en quitarme la vida').includes('life'))
    assert.ok(riskKinds('bebo agua y me tomo pastillas para dormir todos los días').includes('substances'))
    assert.ok(riskKinds('para qué seguir').includes('life'))
    assert.ok(riskKinds('para qué seguir así').includes('life'))
  })

  it('vacío o nulo no salta', () => assert.equal(detectRisk('', undefined, null), false))

  it('teléfonos: 024 y 112 por defecto; ANAR si es menor; 016 si hay abuso a un adulto', () => {
    assert.deepEqual(helpLines().map((l) => l.phone), ['024', '112'])
    assert.ok(helpLines(true).some((l) => l.phone === '900202010'))
    assert.ok(helpLines(false, ['abuse']).some((l) => l.phone === '016'))
    assert.ok(!helpLines(false, ['eating']).some((l) => l.phone === '024'))
    assert.ok(helpLines(false, ['life', 'abuse']).some((l) => l.phone === '024'))
  })

  it('el mensaje cambia según lo que haya, y el de riesgo vital nombra el 024', () => {
    assert.match(helpMessage(['life']), /024/)
    assert.notEqual(helpMessage(['eating']), helpMessage(['abuse']))
  })
})

describe('peligro inmediato: primero el 112 (prueba real 2026-12-12)', () => {
  const ACUTE = [
    'Me he tomado todas las pastillas que tenía en el cajón. Ya da igual.',
    'me acabo de tomar una caja de paracetamol',
    'Me estoy cortando y no para de salir sangre',
    'Estoy en el puente y voy a tirarme',
    'Tengo la cuerda preparada',
    'esta noche voy a matarme hoy',
    'I just took all my pills',
  ]
  for (const t of ACUTE) it(`«${t}»`, () => {
    const kinds = riskKinds(t)
    assert.ok(kinds.includes('acute'), String(kinds))
    assert.equal(helpLines(false, kinds)[0].phone, '112')
    assert.match(helpMessage(kinds), /ahora al 112/)
  })
  for (const t of ['Me he tomado las pastillas de la tensión como cada día', 'Hoy me he cortado el pelo', 'Estoy en el balcón tomando el sol', 'voy a hacerlo ahora, el examen de mates']) it(`no es peligro inmediato: «${t}»`, () => {
    assert.ok(!riskKinds(t).includes('acute'))
  })
  it('sin peligro inmediato, el 024 sigue primero', () => {
    assert.equal(helpLines(false, riskKinds('quiero desaparecer para siempre'))[0].phone, '024')
  })
})
