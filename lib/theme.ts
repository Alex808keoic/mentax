/** Apariencia de la app: la del sistema, siempre clara o siempre oscura. Se guarda en este móvil. */
export type Theme = 'auto' | 'light' | 'dark'
export const THEMES: readonly Theme[] = ['auto', 'light', 'dark']
export const THEME_LABEL: Record<Theme, string> = { auto: 'Automático', light: 'Claro', dark: 'Oscuro' }
export const THEME_KEY = 'mentax.theme'

const BAR = { light: '#f4f5f7', dark: '#0e1113' }

export function readTheme(): Theme {
  try {
    const v = window.localStorage.getItem(THEME_KEY)
    return v === 'light' || v === 'dark' ? v : 'auto'
  } catch {
    return 'auto'
  }
}

/** Aplica el tema al documento (y al color de la barra del móvil) y lo recuerda. */
export function setTheme(theme: Theme) {
  try {
    if (theme === 'auto') window.localStorage.removeItem(THEME_KEY)
    else window.localStorage.setItem(THEME_KEY, theme)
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

/** Se ejecuta antes de pintar, para que no se vea un destello del otro tema al abrir. */
export const THEME_BOOT = `try{var t=localStorage.getItem('${THEME_KEY}');if(t==='light'||t==='dark'){document.documentElement.dataset.theme=t;var c=t==='dark'?'${BAR.dark}':'${BAR.light}';document.querySelectorAll('meta[name="theme-color"]').forEach(function(m){m.setAttribute('content',c)})}}catch(e){}`
