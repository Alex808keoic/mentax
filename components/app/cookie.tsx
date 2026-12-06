'use client'

import { useEffect, useRef, useState } from 'react'

type Phase = 'closed' | 'cracking' | 'open'

/** El dibujo de la galleta de la suerte (el del boceto). Al abrirse, las mitades se separan y cae el papelito. */
function CookieArt({ phase }: { phase: Phase }) {
  const cracking = phase === 'cracking'
  return (
    <svg className={`cookie-art ${cracking ? 'is-cracking' : ''}`} width="130" height="104" viewBox="0 0 500 400" aria-hidden>
      <defs>
        <linearGradient id="ckFace" x1="0.15" y1="0.05" x2="0.75" y2="1"><stop offset="0" stopColor="#f9d98f" /><stop offset="0.5" stopColor="#eeb352" /><stop offset="1" stopColor="#cf8a30" /></linearGradient>
        <linearGradient id="ckBack" x1="0.2" y1="0" x2="0.8" y2="1"><stop offset="0" stopColor="#f0bd62" /><stop offset="1" stopColor="#c47d27" /></linearGradient>
        <linearGradient id="ckRim" x1="0" y1="0" x2="0.6" y2="1"><stop offset="0" stopColor="#c9802c" /><stop offset="1" stopColor="#9a561a" /></linearGradient>
      </defs>
      <path className="sparkle s1" d="M30 60 l6 15 15 6 -15 6 -6 15 -6 -15 -15 -6 15 -6z" fill="#f2a516" />
      <path className="sparkle s2" d="M455 40 l4.5 11 11 4.5 -11 4.5 -4.5 11 -4.5 -11 -11 -4.5 11 -4.5z" fill="#9b87f5" />
      <path className="sparkle s3" d="M475 150 l4 9 9 4 -9 4 -4 9 -4 -9 -9 -4 9 -4z" fill="#f2a516" />
      <ellipse cx="250" cy="372" rx="200" ry="18" fill="#8a5a14" opacity="0.15" />
      <g className="cookie-half back">
        <path d="M212 40 C285 18 382 62 407 142 C419 182 423 210 419 230 C380 228 336 220 300 212 C285 150 255 85 212 40 Z" fill="url(#ckBack)" />
        <path d="M300 212 C338 222 388 230 419 230 C392 240 340 238 304 226 Z" fill="#6e3a0f" opacity="0.75" />
        <path d="M300 60 C350 70 390 110 400 160" fill="none" stroke="#fde3a8" strokeWidth="10" strokeLinecap="round" opacity="0.45" />
        <circle cx="350" cy="140" r="3.5" fill="#a3651f" opacity="0.45" /><circle cx="380" cy="190" r="3" fill="#a3651f" opacity="0.45" /><circle cx="330" cy="100" r="3" fill="#a3651f" opacity="0.4" />
      </g>
      <g className="cookie-paper">
        <path d="M352 232 L478 278 L470 302 L344 256 Z" fill="#000" opacity="0.08" />
        <path d="M350 222 L476 268 L468 292 L342 246 Z" fill="#fff" stroke="#e6d8bc" strokeWidth="2.5" />
        <path d="M372 244 L446 271" stroke="#d9594a" strokeWidth="5" strokeLinecap="round" strokeDasharray="13 8" opacity="0.85" />
      </g>
      <g className="cookie-half front">
        <path d="M212 40 C140 30 70 92 58 170 C50 232 120 302 332 340 C318 300 306 255 300 212 C290 145 255 82 212 40 Z" fill="url(#ckRim)" />
        <path d="M216 54 C152 48 92 104 84 176 C78 226 140 290 322 324 C311 290 302 252 297 214 C287 150 255 92 216 54 Z" fill="url(#ckFace)" />
        <path d="M216 54 C255 92 287 150 297 214 C302 252 311 290 322 324" fill="none" stroke="#9a561a" strokeWidth="6" strokeLinecap="round" opacity="0.55" />
        <path d="M226 72 C260 108 282 160 290 214" fill="none" stroke="#fff0c8" strokeWidth="5" strokeLinecap="round" opacity="0.55" />
        <ellipse cx="170" cy="150" rx="62" ry="34" fill="#fff6dc" opacity="0.35" transform="rotate(-35 170 150)" />
        <ellipse cx="150" cy="128" rx="20" ry="9" fill="#fff" opacity="0.55" transform="rotate(-38 150 128)" />
        <path d="M92 200 C112 252 190 300 300 322" fill="none" stroke="#b56f25" strokeWidth="5" strokeLinecap="round" opacity="0.35" />
        <circle cx="130" cy="210" r="3.5" fill="#a8641f" opacity="0.5" /><circle cx="200" cy="230" r="3" fill="#a8641f" opacity="0.45" /><circle cx="240" cy="160" r="3" fill="#a8641f" opacity="0.45" /><circle cx="180" cy="270" r="3.5" fill="#a8641f" opacity="0.45" /><circle cx="250" cy="280" r="3" fill="#a8641f" opacity="0.4" />
      </g>
    </svg>
  )
}

/** Las dos mitades rotas, pequeñas, encima de la frase. */
function BrokenCookie() {
  return (
    <svg width="64" height="44" viewBox="0 0 560 380" aria-hidden>
      <g transform="translate(-30 10) rotate(-14 300 330)">
        <path d="M212 40 C140 30 70 92 58 170 C50 232 120 302 332 340 C318 300 306 255 300 212 C290 145 255 82 212 40 Z" fill="#b06a22" />
        <path d="M216 54 C152 48 92 104 84 176 C78 226 140 290 322 324 C311 290 302 252 297 214 C287 150 255 92 216 54 Z" fill="#eeb85c" />
      </g>
      <g transform="translate(80 20) rotate(14 300 212)">
        <path d="M212 40 C285 18 382 62 407 142 C419 182 423 210 419 230 C380 228 336 220 300 212 C285 150 255 85 212 40 Z" fill="#dfa04a" />
        <path d="M212 40 C255 85 285 150 300 212" fill="none" stroke="#9a561a" strokeWidth="10" strokeLinecap="round" />
      </g>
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
        <div className="cookie-open-head">
          <BrokenCookie />
          <span className="eyebrow warm">Tu galleta de hoy</span>
        </div>
        <p className="cookie-slip">«{phrase}»</p>
        <span className="cookie-foot">Mañana tendrás otra.</span>
      </section>
    )
  }

  const open = () => {
    if (phase !== 'closed' || !phrase) return
    setPhase('cracking')
    onOpen()
    timer.current = setTimeout(() => setPhase('open'), 850)
  }
  return (
    <button type="button" className="cookie cookie-closed" onClick={open} aria-label="Abrir tu galleta de hoy" disabled={!phrase}>
      <CookieArt phase={phase} />
      <span className="cookie-text">
        <b>Tu galleta de hoy</b>
        <span>{phrase ? 'Tócala para abrirla. Solo una vez al día.' : 'Preparando tu frase…'}</span>
      </span>
    </button>
  )
}
