'use client'

/**
 * Lo que rodea al reloj de una caja: el aviso al acabar (dos notas suaves y vibración) y la pantalla encendida
 * mientras corre, para que el móvil no se bloquee y el aviso llegue. Con la app cerrada no puede avisar.
 */
import { useEffect, useRef, useState } from 'react'
import type { ActiveBox } from '@/lib/model'
import { boxClock } from '@/lib/plan/timebox'

const MUTE_KEY = 'mentax.box.mute'
let audio: AudioContext | null = null

/** El navegador solo deja sonar tras un toque: se llama al empezar, seguir o abrir una caja. */
export function primeSound() {
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') void audio.resume()
  } catch {
    // Sin sonido: queda la vibración y lo que se ve.
  }
}

export function isMuted(): boolean {
  try {
    return window.localStorage.getItem(MUTE_KEY) !== null
  } catch {
    return false
  }
}

export function setMuted(muted: boolean) {
  try {
    if (muted) window.localStorage.setItem(MUTE_KEY, '1')
    else window.localStorage.removeItem(MUTE_KEY)
  } catch {
    // No se recuerda; nada más.
  }
}

function ring() {
  try {
    navigator.vibrate?.([180, 90, 180])
  } catch {
    // Sin vibración, nada.
  }
  if (isMuted() || !audio || audio.state !== 'running') return
  const start = audio.currentTime
  for (const [i, hz] of [587, 880].entries()) {
    const at = start + i * 0.28
    const osc = audio.createOscillator()
    const gain = audio.createGain()
    osc.frequency.value = hz
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(0.22, at + 0.03)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.9)
    osc.connect(gain).connect(audio.destination)
    osc.start(at)
    osc.stop(at + 0.95)
  }
}

/** La hora, cada medio segundo mientras hace falta (y al volver a la app). */
export function useNow(active: boolean, every = 500, changed?: unknown): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    const tick = () => setNow(Date.now())
    tick()
    const id = setInterval(tick, every)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
    }
    // `changed`: al pausar o añadir tiempo, la hora se pone al día en el momento.
  }, [active, every, changed])
  return now
}

/** Avisa una vez cuando se acaba el tiempo. Si acabó con la app cerrada, no suena al volver: solo se enseña. */
export function useBoxAlarm(box: ActiveBox | null | undefined, onEnd: () => void) {
  const latest = useRef(onEnd)
  useEffect(() => {
    latest.current = onEnd
  })
  useEffect(() => {
    if (!box || box.runningSince === null) return
    if (boxClock(box, Date.now()).ended) return
    const check = () => {
      const clock = boxClock(box, Date.now())
      if (!clock.ended) return
      stop()
      // Con varios minutos de más, el móvil estaba dormido: ya no es un aviso.
      if (Date.now() - (box.runningSince ?? 0) + box.elapsed < (box.minutes + box.extra) * 60_000 + 90_000) ring()
      latest.current()
    }
    const id = setInterval(check, 500)
    document.addEventListener('visibilitychange', check)
    const stop = () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', check)
    }
    return stop
  }, [box])
}

/** La pantalla no se apaga sola mientras corre (donde el móvil lo permita). */
export function useScreenOn(on: boolean) {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let gone = false
    const ask = async () => {
      if (document.visibilityState !== 'visible') return
      try {
        const next = await navigator.wakeLock.request('screen')
        if (gone) void next.release()
        else lock = next
      } catch {
        // Batería baja o sin permiso: la pantalla se apagará como siempre.
      }
    }
    void ask()
    // Al salir de la app el móvil lo suelta: se vuelve a pedir al volver.
    document.addEventListener('visibilitychange', ask)
    return () => {
      gone = true
      document.removeEventListener('visibilitychange', ask)
      void lock?.release().catch(() => {})
    }
  }, [on])
}
