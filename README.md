# Mentax

Reflexión personal de cada noche: escribes cómo ha ido el día y Mentax te contesta, te pregunta y te ayuda con tus tareas, tus objetivos y el repaso de la semana. Forma parte del ecosistema AX (Axthletics, Finax, Mentax y AXIS).

Mentax no es terapia ni sustituye a un profesional. Si algo de lo que escribes indica una crisis, la app muestra ayuda (024, 112 y, según el caso, 016 o ANAR) aunque la IA no responda o no haya conexión.

## Desarrollo

```bash
pnpm install
pnpm dev          # http://localhost:3000
pnpm test         # tests de lógica (node --test)
pnpm typecheck
pnpm build
```

Next.js 16 (lee `AGENTS.md`: esta versión trae cambios; la documentación está en `node_modules/next/dist/docs/`), React 19, TypeScript, pnpm.

## Pantallas

`components/app/screens/`

- **Hoy** (`today.tsx`): las tareas del día por momentos (mañana, tarde y noche), la racha, la galleta con la frase del día y la reflexión de la noche. Con «Ayer» se ve el día anterior. Las tareas y los deberes se pueden empezar con reloj, y «Organizar tu día» abre el calendario para ponerles hora.
- **Reflexión** (`night.tsx`, piezas en `components/app/journal.tsx`): dices cómo ha ido el día, escribes en una página que te guía y eliges: contárselo a Mentax (contesta y puedes seguir hablando) o «Solo para mí». Al cerrar puedes apuntar algo para mañana. Debajo, «Tu diario»: todas tus páginas, con buscador. El borrador se guarda solo. Antes de las 7 de la mañana todavía es la noche anterior, y si no la escribiste, la de ayer se puede escribir hasta que acabe el día siguiente (`lib/plan/night-day.ts`).
- **Objetivos** (`goals.tsx`): objetivos a corto, medio y largo plazo, con fecha o con cifra, y recomendaciones según «la vida que quieres» (`lib/plan/vision.ts`).
- **Estudio** (`study.tsx`): deberes, exámenes y trabajos, solo para estudiantes (`lib/plan/study.ts`). Un examen se puede repartir en varios ratos (`lib/plan/exam-boxes.ts`); si un día falla, su rato pasa solo a otro.
- **Tú** (`me.tsx`): lo que Mentax ve en ti, lo que has dicho que no te proponga, tu ritmo (lo que calculas frente a lo que tardas), tus valores y los repasos pasados.
- **Repaso del domingo** (`review.tsx`): el domingo (o el lunes, si se pasó) se repasa la semana y se fijan los objetivos de la siguiente (`lib/plan/review.ts`).
- **Ajustes** (`settings.tsx`): perfil, cuenta y nube, compartir con AXIS, ayuda, descargar los datos, recuperar una copia y borrarlo todo.

### Cómo guía la página

`lib/plan/journal.ts`. Una sola página y una pregunta cada vez, sin elegir nada antes de escribir. Empieza siempre por «¿Qué te ha pasado hoy?» y, si quieres, sigue con lo que sentiste y con lo que te llevas; esas dos cambian según el ánimo y lo que has sentido. «Escribir de otra cosa» abre otros temas. Con «2 minutos» en las preguntas iniciales, solo salen la primera y la última.

Por qué así (el efecto de escribir es real, pero pequeño: r = 0,075 en 146 estudios, y g = 0,127 entre los 10 y los 18 años; no se promete más):

- **Preguntas que guían**: con ellas funciona mejor que sin ellas (en salud psicológica, r = 0,094 frente a 0,011). [Frattaroli, 2006](https://pubmed.ncbi.nlm.nih.gov/17073523/); adolescentes: [Travagin y otros, 2015](https://pubmed.ncbi.nlm.nih.gov/25656314/).
- **Sentir y pensar**: juntar lo que sientes con lo que entiendes ayuda más que solo desahogarse. [Ullrich y Lutgendorf, 2002](https://link.springer.com/article/10.1207/S15324796ABM2403_10).
- **Distancia con lo malo**: en un día malo no se pregunta «por qué» y se propone verlo desde fuera, para no darle vueltas. [Ayduk y Kross, 2010](https://pmc.ncbi.nlm.nih.gov/articles/PMC2881638).
- **Poner nombre a lo que sientes** ya calma algo. [Torre y Lieberman, 2018](https://journals.sagepub.com/doi/10.1177/1754073917742706).
- **«Solo para mí»**: cuando nadie iba a leerlo, el efecto en salud psicológica fue mayor, aunque la diferencia es solo marginal (Frattaroli, 2006).
- **«¿Algo para mañana?»**: escribir lo pendiente antes de dormir ayudó a dormirse antes (un estudio, 57 personas). [Scullin y otros, 2018](https://pmc.ncbi.nlm.nih.gov/articles/PMC5758411).

Reglas: el ánimo que dice la persona (`mood`) manda sobre el que lee la IA (`dayMood`). Lo «Solo para mí» (`private`) no llega a la IA por ningún camino: lo que ella lee sale de `dayText` y `dayChat`, y hay una prueba que recorre todas las tareas (`lib/ai/night-recall.test.ts`). Con señales de riesgo no hay más preguntas ni «para mañana»: solo la ayuda.

### Lo que propone cada día

1. **Los hechos de hoy** (`lib/plan/day-facts.ts`): si hay clase, si ya entrena, el examen más cercano, lo que ya tiene, la hora y cómo está.
2. **Las propuestas** (`lib/plan/proposals.ts`): del banco de tareas se quita lo que hoy no pega y se ordena por lo que hace más que no sale y lo que suele hacer. En un día cargado, menos y más cortas. Si nada encaja, no rellena.
3. **La IA** las concreta con esos mismos hechos, y lo que devuelve se comprueba (`lib/plan/plan-check.ts`): lo vago, repetido, rechazado o que no pega se descarta y se queda la propuesta de siempre. El motivo que se ve debajo lo escribe la app, no la IA.
4. **Lo que no quieres** (`lib/plan/feedback.ts`, ajuste `planFeedback`): «Hoy no» descansa 5, 21 y 90 días; «Nunca» no vuelve hasta que se recupera en «Tú».
5. **Lo que ha visto en tus días** (`lib/plan/patterns.ts`): lo que va con tus días buenos sale antes, lo de los objetivos va a la hora en que te salen las cosas, y un objetivo atascado (tres seguidas sin hacer) pasa a «decidir qué día y a qué hora».

`scripts/eval/plan.ts` prueba el plan con la IA real (con personas inventadas).

### Patrones y fichas de experto

- **Patrones** (`lib/plan/patterns.ts`): los calcula la app, sin IA: qué va con tus días mejores, un hábito que se cae, el móvil, el día después de uno malo y a qué hora te salen las cosas. Piden al menos 8 días de cada lado y una diferencia difícil de explicar por azar; hay una prueba con días inventados al azar. Dicen que dos cosas van juntas, nunca que una cause la otra, y callan si hace menos de 14 días se recomendó ayuda. Salen en «Tú» y se pasan a la IA como hechos.
- **Fichas** (`lib/ai/knowledge.ts`): 30 temas (estudiar, dormir, enfado, amigos, casa, vergüenza…) con lo que se sabe de cada uno. Van dos como mucho, según lo que escribes ahora. No van con señales de riesgo, si hace poco contaste algo serio ni con un texto muy corto. Una ficha nueva necesita su ejemplo en `knowledge.test.ts`.

### El calendario del día

«Organizar tu día» es un calendario a cuadros, de hoy y los 6 días siguientes (`day-plan.tsx`, `day-grid.tsx` y `block-sheet.tsx` en `components/app/`; cuentas en `lib/plan/day-grid.ts` y `lib/plan/dayplan.ts`; estilos en `app/calendar.css`).

- Hay dos tipos de bloque: lo que pones tú a mano (estudiar, baloncesto…; ajuste `busy`, con color y un día suelto o cada semana) y las tareas y deberes de hoy con hora (ajuste `dayPlan`, solo del día).
- Tocar una hora crea y tocar un bloque lo cambia. Con el ratón se arrastra directamente; con el dedo hay que mantener pulsado, para que deslizar el día no mueva nada. Todo cae en cuartos de hora; la hora exacta se pone en la ficha.
- Mover algo que se repite solo cambia ese día: la serie lo salta (`skip`) y queda una copia suelta. «Todas las semanas» está en su ficha.
- «Que lo coloque Mentax» pone las 3 cosas más urgentes en los huecos, con descansos. Si vas tarde, «Recolocar» mueve solo lo que ya no llega a su hora.
- En Hoy se ven las próximas 6 horas como mucho.

### Cajas de tiempo

Una caja es un rato con límite para una sola cosa (`lib/plan/timebox.ts`; pantallas en `components/app/box-*.tsx` y `exam-sheet.tsx`; estilos en `app/timebox.css`).

- El reloj sale de la hora de empezar, no de contar segundos: aguanta recargas y el móvil bloqueado. El aviso solo suena con la app abierta.
- Solo hay una en marcha, y no viaja a la nube ni a las copias (`activeBox`). Las terminadas se guardan en `boxes`.
- Las cajas no cuentan en el % del día ni se envían a la IA o a AXIS. No llevan reloj la reflexión, los amigos, el descanso ni el sueño.
- Tu ritmo sale a partir de 3 veces, con la mediana: un día raro no lo cambia.

## Datos

- **En el móvil**: IndexedDB con Dexie (`lib/store/db.ts`, base `mentax-app`). Tablas: settings, tasks, completions, days, nights, objectives, reviews, cookies y boxes.
- **Validación**: todo lo que se lee de la base o llega de la nube pasa por `lib/store/sanitize.ts`. Un registro roto se arregla o se ignora, nunca tumba una pantalla. Si algo falla, `app/error.tsx` permite reintentar y descargar los datos.
- **Copias**: «Descargar mis datos» exporta un JSON y «Recuperar desde una copia» lo valida y lo restaura en una sola transacción (`lib/store/backup.ts` y `lib/store/legacy.ts`).
- **Nube (opcional)**: con cuenta, los datos se sincronizan entre dispositivos en Supabase, en la tabla `app_records`, alojada en la UE y con RLS (`lib/ecosystem/cloud-sync.ts` y `mentax-sync.ts`). Se sincroniza al abrir, al volver a la app, al salir y cada minuto.
- **AXIS**: solo recibe números (ánimo, constancia y progreso), nunca lo que escribes (`lib/ecosystem/snapshot.ts`).

## IA

- `POST /api/ai` (`app/api/ai/route.ts`) atiende las tareas `night`, `nightChat`, `cookie`, `week`, `weekGoals`, `insights`, `plan`, `memory`, `goalIdeas` y `visionRead`.
- Prompts en `lib/ai/prompts.ts`; validación y limpieza de las respuestas en `lib/ai/contract.ts`. Lo que escribe la persona va dentro de un bloque `<datos>` que su texto no puede cerrar.
- **Solo proveedores gratuitos**: primero Cloudflare Workers AI y, si falla o llega a su límite, Groq (`lib/ai/cloudflare.ts`). Vercel AI Gateway, que puede costar dinero, solo se usa si no hay ninguno de los dos. La cabecera `x-mentax-provider` dice quién contestó.
- Solo atiende peticiones de la propia web (`lib/ai/origin.ts`). Esto no es autenticación: frena el uso desde otras webs, no a alguien decidido.
- Sin IA, la app sigue funcionando: tiene preguntas y frases locales.

## Seguridad emocional

- `lib/safety.ts` detecta, sin IA, riesgo para la vida, autolesiones, abuso, problemas con la comida, consumo y violencia. Normaliza tildes, abreviaturas («q», «xq», «kiero») y letras repetidas, y evita las falsas alarmas más comunes. Los casos de prueba están en `lib/safety.test.ts`.
- La IA también puede devolver `ayuda`, que nunca se descarta (`lib/ai/safety-contract.test.ts`). Con ayuda, la respuesta no lleva frase motivadora ni menciona rachas.
- Teléfonos: 024 (conducta suicida, gratuito, 24 h), 112 (emergencias), 016 (violencia contra las mujeres, a adultos) y Fundación ANAR 900 20 20 10 (solo a menores).

## Variables

Ver `.env.example`:

- `CF_ACCOUNT_ID`, `CF_API_TOKEN` y `CF_AI_MODEL`: Cloudflare.
- `GROQ_API_KEY` y `GROQ_MODEL`: Groq.

La nube no necesita variables: la dirección y la clave publicable de Supabase están en `lib/ecosystem/client.ts`. La seguridad de los datos depende de RLS, no de que esa clave sea secreta.
