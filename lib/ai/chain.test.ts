import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readAIConfigs } from './cloudflare'
import { sameOrigin } from './origin'

describe('IA: cadena de proveedores y procedencia (auditoría 2026-12, F-IA-1 y F-IA-2)', () => {
  it('Cloudflare y Groq en cadena; AI Gateway solo si no hay ninguno gratuito', () => {
    assert.deepEqual(readAIConfigs({ CF_ACCOUNT_ID: 'a', CF_API_TOKEN: 'b', GROQ_API_KEY: 'c', VERCEL: '1' }).map((c) => c.provider), ['Cloudflare', 'Groq'])
    assert.deepEqual(readAIConfigs({ GROQ_API_KEY: 'c', VERCEL: '1' }).map((c) => c.provider), ['Groq'])
    assert.deepEqual(readAIConfigs({ VERCEL: '1' }).map((c) => c.provider), ['AI Gateway'])
    assert.deepEqual(readAIConfigs({}), [])
  })
  it('solo atiende a la propia web', () => {
    const h = (o: Record<string, string>) => new Headers(o)
    assert.equal(sameOrigin(h({ origin: 'https://mentax.vercel.app', host: 'mentax.vercel.app' })), true)
    assert.equal(sameOrigin(h({ origin: 'http://localhost:3000', host: 'localhost:3000' })), true)
    assert.equal(sameOrigin(h({ origin: 'https://otra-web.com', host: 'mentax.vercel.app' })), false)
    assert.equal(sameOrigin(h({ host: 'mentax.vercel.app' })), false)
    assert.equal(sameOrigin(h({ origin: 'https://mentax.vercel.app', 'x-forwarded-host': 'mentax.vercel.app', host: 'interno' })), true)
  })
})
