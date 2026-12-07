'use client'

import { useEffect, useRef, useState } from 'react'
import { Chevron } from './ui'

type Phase = 'closed' | 'cracking' | 'open'

const CRUST = '#c5832f'
const FACE = '#efbb63'
const BACK = '#e0a24c'
const FRONT_RIM = 'M212 40 C140 30 70 92 58 170 C50 232 120 302 332 340 C318 300 306 255 300 212 C290 145 255 82 212 40 Z'
const FRONT_FACE = 'M216 58 C154 52 96 106 88 176 C82 224 142 286 318 318 C307 286 299 250 294 214 C285 152 254 96 216 58 Z'
const BACK_HALF = 'M212 40 C285 18 382 62 407 142 C419 182 423 210 419 230 C380 228 336 220 300 212 C285 150 255 85 212 40 Z'

/** La galleta, plana y en dos tonos (como los iconos). Al abrirse, las mitades se separan y cae el papelito. */
function CookieArt({ phase }: { phase: Phase }) {
  return (
    <svg className={`cookie-art ${phase === 'cracking' ? 'is-cracking' : ''}`} width="48" height="40" viewBox="40 20 400 330" aria-hidden>
      <g className="cookie-half back"><path d={BACK_HALF} fill={BACK} /></g>
      <g className="cookie-paper"><path d="M350 222 L436 254 L428 278 L342 246 Z" fill="#fff" stroke="#e6d8bc" strokeWidth="4" /></g>
      <g className="cookie-half front">
        <path d={FRONT_RIM} fill={CRUST} />
        <path d={FRONT_FACE} fill={FACE} />
      </g>
    </svg>
  )
}

/** Las dos mitades rotas, pequeñas, junto a la frase. */
function BrokenCookie() {
  return (
    <svg width="48" height="34" viewBox="0 0 560 380" aria-hidden style={{ flex: 'none' }}>
      <g transform="translate(-30 10) rotate(-14 300 330)">
        <path d={FRONT_RIM} fill={CRUST} />
        <path d={FRONT_FACE} fill={FACE} />
      </g>
      <g transform="translate(80 20) rotate(14 300 212)"><path d={BACK_HALF} fill={BACK} /></g>
    </svg>
  )
}

/**
 * La galleta de la suerte de hoy: se abre una sola vez al día. `opened`: ya se abrió hoy (se ve la frase).
 * `onOpen` guarda que se ha abierto; la frase ya está lista antes de tocarla.
 */
export function FortuneCookie({ phrase, opened, onOpen }: { phrase: string | null; opened: boolean; onOpen: () => void }) {
  const [phase, setPhase] = useState<Phase>(opened ? 'open' : 'closed')
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => {
    if (opened) setPhase((p) => (p === 'closed' ? 'open' : p))
  }, [opened])

  if (phase === 'open' && phrase) {
    return (
      <section className="cookie cookie-open" aria-label="Tu galleta de hoy">
        <BrokenCookie />
        <span className="cookie-text">
          <span>Tu galleta de hoy</span>
          <p className="cookie-phrase">{phrase}</p>
        </span>
      </section>
    )
  }

  const open = () => {
    if (phase !== 'closed' || !phrase) return
    setPhase('cracking')
    onOpen()
    try {
      navigator.vibrate?.(12)
    } catch {
      // Sin vibración, nada.
    }
    timer.current = setTimeout(() => setPhase('open'), 850)
  }
  return (
    <button type="button" className="cookie" onClick={open} aria-label="Abrir tu galleta de hoy" disabled={!phrase}>
      <CookieArt phase={phase} />
      <span className="cookie-text">
        <b>Tu galleta de hoy</b>
        <span>{phrase ? 'Toca para abrirla' : 'Preparando tu frase…'}</span>
      </span>
      {phrase && <Chevron />}
    </button>
  )
}
