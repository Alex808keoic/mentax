import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { applyMemoryUpdate, EMPTY_MEMORY, forget, MAX_MEMORY, memoryLines, type Memory } from './memory'
import { cleanMemory } from '../ai/contract'

const none = { nuevos: [], cambiar: [], quitar: [], estilo: null }

describe('la memoria de Mentax', () => {
  it('añade, cambia y quita lo que dice la IA', () => {
    let m: Memory = applyMemoryUpdate(EMPTY_MEMORY, { ...none, nuevos: [{ tipo: 'persona', texto: 'Su hermano Pablo' }, { tipo: 'fecha', texto: 'Examen de mates el 15' }] }, '2026-12-01')
    assert.deepEqual(m.items.map((i) => i.id), ['m1', 'm2'])
    m = applyMemoryUpdate(m, { ...none, cambiar: [{ id: 'm1', texto: 'Su hermano Pablo, de 12 años' }], quitar: ['m2'], estilo: 'Escribe corto y con humor' }, '2026-12-02')
    assert.deepEqual(memoryLines(m), ['[persona] Su hermano Pablo, de 12 años'])
    assert.equal(m.style, 'Escribe corto y con humor')
    assert.equal(m.items[0].since, '2026-12-02')
  })

  it('no repite lo que ya sabe y mantiene el estilo si no hay uno nuevo', () => {
    let m = applyMemoryUpdate(EMPTY_MEMORY, { ...none, nuevos: [{ tipo: 'gusto', texto: 'Le encanta el baloncesto' }], estilo: 'Coloquial' }, '2026-12-01')
    m = applyMemoryUpdate(m, { ...none, nuevos: [{ tipo: 'gusto', texto: 'le encanta el BALONCESTO.' }] }, '2026-12-02')
    assert.equal(m.items.length, 1)
    assert.equal(m.style, 'Coloquial')
  })

  it('como mucho guarda MAX_MEMORY cosas y se quedan las más nuevas', () => {
    let m: Memory = EMPTY_MEMORY
    for (let i = 0; i < MAX_MEMORY + 5; i++) m = applyMemoryUpdate(m, { ...none, nuevos: [{ tipo: 'dato', texto: `Cosa número ${i}` }] }, `2026-11-${String(i % 28 + 1).padStart(2, '0')}`)
    assert.equal(m.items.length, MAX_MEMORY)
    assert.equal(new Set(m.items.map((i) => i.id)).size, MAX_MEMORY)
  })

  it('se puede olvidar una cosa', () => {
    const m = applyMemoryUpdate(EMPTY_MEMORY, { ...none, nuevos: [{ tipo: 'dato', texto: 'Juega al fútbol' }] }, '2026-12-01')
    assert.equal(forget(m, 'm1').items.length, 0)
  })

  it('la limpieza descarta tipos raros e ids que no existen', () => {
    const clean = cleanMemory({ nuevos: [{ tipo: 'secreto', texto: 'x' }, { tipo: 'dato', texto: 'Estudia en Valencia' }], cambiar: [{ id: 'm9', texto: 'y' }], quitar: ['m1', 'zz'], estilo: '' }, ['m1'])
    assert.deepEqual(clean, { nuevos: [{ tipo: 'dato', texto: 'Estudia en Valencia' }], cambiar: [], quitar: ['m1'], estilo: null })
  })
})
