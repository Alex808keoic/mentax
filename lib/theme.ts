/**
 * Apariencia de la app: clara (lo de serie, la primera vez), oscura o la del sistema. Se guarda en este móvil.
 */
export type Theme = 'auto' | 'light' | 'dark'
export const THEMES: readonly Theme[] = ['light', 'dark', 'auto']
export const THEME_LABEL: Record<Theme, string> = { auto: 'Automático', light: 'Claro', dark: 'Oscuro' }
export const THEME_KEY = 'mentax.theme'
/** La primera vez, en blanco aunque el móvil esté en oscuro. */
export const DEFAULT_THEME: Theme = 'light'

const BAR = { light: '#f1f5f6', dark: '#0e1113' }

export function readTheme(): Theme {
  try {
    const v = window.localStorage.getItem(THEME_KEY)
    return v === 'light' || v === 'dark' || v === 'auto' ? v : DEFAULT_THEME
  } catch {
    return DEFAULT_THEME
  }
}

/** Aplica el tema al documento (y al color de la barra del móvil) y lo recuerda. */
export function setTheme(theme: Theme) {
  try {
    window.localStorage.setItem(THEME_KEY, theme)
  } catch {
    // Sin almacenamiento: se aplica solo hasta cerrar.
  }
  applyTheme(theme)
}

export function applyTheme(theme: Theme) {
  const root = document.documentElement
  if (theme === 'auto') delete root.dataset.theme
  else root.dataset.theme = theme
  const dark = theme === 'dark' || (theme === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', dark ? BAR.dark : BAR.light))
}

/** Se ejecuta antes de pintar, para que no se vea un destello del otro tema al abrir. Sin nada guardado: claro. */
export const THEME_BOOT = `try{var t=localStorage.getItem('${THEME_KEY}');if(t!=='dark'&&t!=='auto')t='${DEFAULT_THEME}';if(t!=='auto'){document.documentElement.dataset.theme=t;var c=t==='dark'?'${BAR.dark}':'${BAR.light}';document.querySelectorAll('meta[name="theme-color"]').forEach(function(m){m.setAttribute('content',c)})}}catch(e){document.documentElement.dataset.theme='light'}`
