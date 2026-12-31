/** Lo propio de Mentax en los textos legales (`lib/legal/content.ts`). */
import type { LegalApp } from './content'

export const LEGAL_APP: LegalApp = {
  name: 'Mentax',
  url: 'https://mentax.vercel.app',
  what: 'una app de reflexión personal: escribes cómo te ha ido el día, sigues tu rutina y tus objetivos, y AXIS te ayuda a ver lo que se repite y qué cambiar.',
  access: 'Mentax se abre con la suscripción a Mentax o con el Pack completo. La compra se vincula una vez en la app AXIS.',
  local:
    'Lo que escribes en Mentax se guarda en tu dispositivo: tus noches, tu rutina, tus objetivos, los ratos que mides con el reloj y tu plan de la tarde, tus conversaciones con AXIS y lo que AXIS recuerda de ti.',
  cloud: [
    'Una copia de tus datos de Mentax, para tenerlos en otro dispositivo. Puedes borrarla desde Ajustes («Borrar la copia de la nube»).',
    'Si lo activas en Ajustes, un resumen semanal para la app AXIS (tu rutina, tu racha y el porcentaje de cada día). Nunca lo que escribes. «Dejar de compartir» lo borra.',
  ],
  ai: 'Cuando AXIS lee tu noche, habla contigo, resume tu semana, te prepara el plan del día o te propone objetivos, la IA recibe lo que has escrito para esa tarea y el contexto mínimo que necesita (por ejemplo, tus tareas, tus exámenes, lo que tienes a una hora y las propuestas que has quitado). Lo que guardas como «Solo para mí» no se envía nunca a la IA. Lo procesa Cloudflare Workers AI y, si falla, Groq.',
  aiProviders: ['Cloudflare: la IA principal.', 'Groq: la IA de reserva, solo si la principal falla.'],
  extras: [
    'Se cuentan las visitas de forma anónima (Vercel Web Analytics, sin cookies), para saber cuánto se usa la app. No sirve para identificarte.',
  ],
  extraProviders: [],
  warnings: [
    'Mentax te ayuda a reflexionar, pero no es terapia ni atención psicológica o médica, y no sustituye a un profesional.',
    'Si estás pasando por un momento muy difícil o piensas en hacerte daño, llama al 024 (atención a la conducta suicida) o al 112, o habla con un adulto de confianza.',
  ],
}
