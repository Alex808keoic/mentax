import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { relatedTo, whenTold } from './recall'

const ABUELO = 'Hoy me desperte y luego de desayunar la mayoría de tiempo trabaje en mis proyectos mucho tiempo algo positivo, aunque que creo que al igual tuve que hablar mas con el abuelo en algunos momentos'
const same = (s: string) => s

describe('recordar solo lo que viene a cuento', () => {
  const past = [
    'Entrené y por la noche tenía más energía, aunque me levanté cansado.',
    'Mis amigos se rieron de mí otra vez y siento que no me respetan.',
    'Le pedí a un compañero que dejara de molestarme.',
    'Estuve mucho tiempo con el móvil.',
    'Comí con mis abuelos y me quedé con ganas de estar más con ellos.',
  ]

  it('caso real 2026-12-23: habla de proyectos y del abuelo, no salen los amigos ni el respeto', () => {
    assert.deepEqual(relatedTo(ABUELO, past, same), [past[4]])
  })

  it('si habla de los amigos, sí recuerda lo que pasó con ellos', () => {
    const r = relatedTo('Otra vez mis colegas se han burlado de mí', past, same)
    assert.ok(r.includes(past[1]))
    assert.ok(r.includes(past[2]))
    assert.ok(!r.includes(past[3]))
  })

  it('reconoce la misma palabra en otra forma, con o sin tildes', () => {
    assert.equal(relatedTo('manana entreno', ['Entrenar le da energía'], same).length, 1)
    assert.equal(relatedTo('tengo exámenes', ['Examen de mates el 15'], same).length, 1)
  })

  it('un texto sin tema no trae recuerdos, y respeta el máximo', () => {
    assert.deepEqual(relatedTo('Hoy bien, nada más', past, same), [])
    assert.equal(relatedTo('abuelo', ['abuelo uno', 'abuelo dos', 'abuelo tres'], same, 2).length, 2)
  })

  it('dice cuándo lo contó', () => {
    assert.equal(whenTold('2026-12-22', '2026-12-23'), 'el día anterior')
    assert.equal(whenTold('2026-12-18', '2026-12-23'), 'hace 5 días')
    assert.equal(whenTold('2026-11-25', '2026-12-23'), 'hace 4 semanas')
    assert.equal(whenTold('2026-09-23', '2026-12-23'), 'hace 3 meses')
  })
})
