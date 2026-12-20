'use client'

/**
 * El acceso a Mentax (D-036 de AXIS): entrar con Google es obligatorio y Mentax solo se abre con una
 * suscripción activa en Whop, a Mentax o al Pack completo (o con tu email en la lista blanca).
 *
 * El servidor decide (`/api/access`); aquí solo se elige qué pantalla enseñar. Los datos de este
 * dispositivo no se tocan: con o sin acceso, siguen guardados donde estaban.
 *
 * La compra se vincula en AXIS, la única app que habla con «Iniciar sesión con Whop»: desde aquí se va a
 * `AXIS/?vincular=<este origen>` y AXIS devuelve aquí con `?whop=linked` (o `error`, `cancelled`).
 */
import { useEffect, useState, type ReactNode } from 'react'
import { ArrowRight, ExternalLink, Link2, WifiOff } from 'lucide-react'
import { useEcosystem } from '@/components/mentax/ecosystem'
import { Loading } from '@/components/app/ui'
import { useAccess } from '@/lib/access/use-access'
import { LegalLinks } from '@/components/legal/legal-page'
import { AXIS_URL, ecosystemToken, storedUserId } from '@/lib/ecosystem/client'

/** AXIS, donde se vincula la compra. Para probar en local: `NEXT_PUBLIC_AXIS_URL=http://localhost:3000`. */
const AXIS_LINK_URL = (process.env.NEXT_PUBLIC_AXIS_URL || AXIS_URL).replace(/\/+$/, '')
/** Si no llega del servidor (sin conexión), la página de Mentax en Whop. */
const FALLBACK_PRODUCT_URL = 'https://whop.com/axis-web-beta-vercel-app/'

type WhopResult = 'linked' | 'error' | 'cancelled' | null

/** Lee una vez `?whop=…` (la vuelta de AXIS) y lo quita de la dirección. */
function useWhopResult(): WhopResult {
  const [result, setResult] = useState<WhopResult>(null)
  useEffect(() => {
    const url = new URL(window.location.href)
    const value = url.searchParams.get('whop')
    if (value === 'linked' || value === 'error' || value === 'cancelled') setResult(value)
    if (value) {
      url.searchParams.delete('whop')
      history.replaceState(history.state, '', url.pathname + url.search + url.hash)
    }
  }, [])
  return result
}

const getToken = () => ecosystemToken()

export function AccessGate({ children }: { children: ReactNode }) {
  const eco = useEcosystem()
  const whopResult = useWhopResult()
  // Sin conexión, Supabase no puede renovar una sesión caducada y avisa «sin sesión», pero la deja guardada:
  // con ella vale el último acceso bueno de este dispositivo (3 días como máximo).
  const [offline, setOffline] = useState(false)
  useEffect(() => {
    const update = () => setOffline(navigator.onLine === false)
    update()
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  const userId = eco.account.status === 'signedIn' ? eco.account.userId : eco.account.status === 'signedOut' && offline ? storedUserId() : null
  const access = useAccess(userId, getToken)

  if (eco.account.status === 'checking') return <Frame><div className="screen"><Loading text="Cargando…" /></div></Frame>
  if (!userId) return <SignIn />
  if (access.status === 'checking') return <Frame><div className="screen"><Loading text="Comprobando tu suscripción…" /></div></Frame>
  if (access.status === 'ok') return <>{children}</>

  if (access.status === 'unreachable') {
    return (
      <Screen
        icon={<WifiOff size={30} strokeWidth={1.9} aria-hidden />}
        title="No se ha podido comprobar tu suscripción"
        text="Conéctate a internet para abrir Mentax. Sin conexión solo se abre si la comprobaste en los últimos 3 días. Tus datos siguen guardados en este móvil."
      >
        <button type="button" className="btn-primary" onClick={access.recheck}>Reintentar</button>
      </Screen>
    )
  }
  if (access.reason === 'signed-out') return <SignIn />

  const linked = access.reason === 'no-subscription'
  const notice =
    access.reason === 'not-configured'
      ? 'Mentax no está bien configurado ahora mismo. Inténtalo más tarde.'
      : whopResult === 'linked' && linked
        ? 'Tu cuenta de Whop está vinculada, pero no tiene Mentax ni el Pack completo activos.'
        : whopResult === 'error'
          ? 'No se ha podido vincular tu compra. Inténtalo otra vez.'
          : null
  return <Paywall email={eco.account.status === 'signedIn' ? eco.account.email : null} productUrl={access.productUrl ?? FALLBACK_PRODUCT_URL} linked={linked} notice={notice} onSignOut={() => void eco.signOut()} />
}

/** El marco de la app (en el ordenador, el móvil centrado). */
function Frame({ children }: { children: ReactNode }) {
  return (
    <main className="app-shell">
      <div className="phone-frame">{children}</div>
    </main>
  )
}

function Screen({ icon, title, text, children, foot }: { icon?: ReactNode; title: string; text: string; children: ReactNode; foot?: ReactNode }) {
  return (
    <Frame>
      <div className="onb">
        <section className="onb-intro">
          <div className="onb-hello">
            <div className="onb-logo" aria-hidden>
              {icon ?? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src="/mentax-cerebro.png" alt="" />
              )}
            </div>
            <h1>{title}</h1>
            <p>{text}</p>
          </div>
        </section>
        <footer className="onb-foot">
          {children}
          {foot}
          <LegalLinks />
        </footer>
      </div>
    </Frame>
  )
}

function SignIn() {
  const eco = useEcosystem()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return (
    <Screen
      title="Entra en Mentax"
      text="Entra con tu cuenta de Google: la misma de AXIS, Axthletics y Finax. Lo que ya tengas en este móvil se queda tal cual."
    >
      <button
        type="button"
        className="btn-primary"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          setError('')
          const failure = await eco.enter()
          if (failure) {
            setError('No se ha podido entrar. Inténtalo de nuevo.')
            setBusy(false)
          }
        }}
      >
        {busy ? 'Abriendo Google…' : 'Entrar con Google'}
        {!busy && <ArrowRight size={18} strokeWidth={2.2} aria-hidden />}
      </button>
      {error && <p className="form-error" role="alert">{error}</p>}
    </Screen>
  )
}

function Paywall({ email, productUrl, linked, notice, onSignOut }: { email: string | null; productUrl: string; linked: boolean; notice: string | null; onSignOut: () => void }) {
  const [busy, setBusy] = useState(false)
  const link = () => {
    setBusy(true)
    window.location.assign(`${AXIS_LINK_URL}/?vincular=${encodeURIComponent(window.location.origin)}`)
  }
  return (
    <Screen
      title="Mentax necesita una suscripción"
      text={
        linked
          ? 'Tu cuenta de Whop no tiene una suscripción activa a Mentax ni al Pack completo (Axthletics, Mentax, Finax y AXIS).'
          : 'Para usar Mentax necesitas una suscripción activa a Mentax o al Pack completo. Tus datos siguen guardados en este móvil.'
      }
      foot={
        <p className="fine center">
          {email ? `Has entrado como ${email}. ` : ''}
          <button type="button" className="btn-link small" onClick={onSignOut}>Usar otra cuenta</button>
        </p>
      }
    >
      {notice && <div className="notice" role="status"><span>{notice}</span></div>}
      <a className="btn-primary" href={productUrl}>
        Ver en Whop
        <ExternalLink size={17} strokeWidth={2.2} aria-hidden />
      </a>
      <button type="button" className="btn-secondary" disabled={busy} onClick={link}>
        <Link2 size={17} strokeWidth={2} aria-hidden />
        {busy ? 'Abriendo AXIS…' : linked ? 'Vincular otra cuenta de Whop' : 'Ya pagué: vincular mi compra'}
      </button>
      <p className="fine center">La compra se vincula una vez en AXIS, que te devuelve aquí.</p>
    </Screen>
  )
}
