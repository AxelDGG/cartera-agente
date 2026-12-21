# Cartera

Pregúntale a tu cartera de cuentas por cobrar y recibe la respuesta ya armada: indicadores, tablas y
gráficas con tus cifras, más acciones que tú apruebas.

> Demo independiente hecha por Axel De Gyves para el equipo de Savio. Datos ficticios. No es un
> producto de Savio ni usa su marca.

<!-- Enlaces de la demo y del video: se agregan al desplegar. -->

## Qué hace

| Preguntas                                       | El agente arma                                                   |
| ----------------------------------------------- | ---------------------------------------------------------------- |
| "¿Quién me debe más?"                           | Concentración de tus mayores deudores, gráfica de saldos y tabla |
| "¿Qué facturas vencen esta semana?"             | Tabla de facturas con estado y una acción por fila               |
| "¿Cómo va mi cobranza contra el mes pasado?"    | Cobrado y facturado por mes, y antigüedad de saldos              |
| "Prepárale un recordatorio a Grupo Punta Brava" | Borrador de WhatsApp que tú apruebas; el envío es simulado       |

Y alrededor de cada respuesta:

- **Guardadas.** Cualquier gráfica se guarda en una colección que vive en tu navegador y se
  consulta cuando quieras. Se guarda el dato, no una imagen, así que se vuelve a pintar nítida; y
  se puede descargar como PNG.
- **Dictado.** Dices la pregunta, el texto aparece en el campo y tú decides cuándo enviarlo.
- **Voz.** "Escuchar explicación" te cuenta la respuesta en voz alta, con subtítulos. La llamada
  hace lo mismo por turnos: explica, escucha tu siguiente pregunta y explica lo que arma.

Tres reglas sostienen todo lo demás:

1. **Tú apruebas.** El agente propone. Nada con efecto ocurre sin un clic, y ese clic va por REST,
   fuera del agente. El modelo no tiene herramientas de escritura.
2. **Las cifras no pasan por el modelo.** El modelo elige bloques y consultas; los números los pone
   el servidor desde los datos. El modelo no puede escribir dígitos: cita cifras con marcadores
   (`{{d1.total_overdue}}`) que resuelve el servidor, y un texto con dígitos sueltos se descarta.
   En voz es igual: lo que se oye lo redacta el servidor desde los datos.
3. **Hecho para México.** Pesos, fechas en español, RFC, PUE y PPD, y "hoy" en hora de Ciudad de México.

## Arquitectura

```
 Navegador (Next.js)                    API (Express, servicio aparte)             Datos
┌───────────────────────────┐  REST  ┌──────────────────────────────────┐      ┌─────────────────────┐
│ TanStack Query            │───────►│ http/  rutas /api/v1, validación │      │ PortfolioRepository │
│  indicadores, recordatorio│◄───────│        raíz de composición       │─────►│  memoria + semilla  │
│ useAgentTurn (useChat)    │  SSE   │ agent/ runTurn(ctx, input, emit) │      │ ReminderOutbox      │
│  └► Renderer de bloques   │◄───────│   ├─ planificador: modelo | guion│      │  simulado + log     │
└───────────────────────────┘        │   └─ valida e hidrata la superficie     └─────────────────────┘
        ▲                            │ tools/ registro único de herramientas
        └── packages/contracts ──────│ domain/ funciones puras (decimal.js)
            (solo zod)               └──────────────────────────────────┘
```

```
apps/web/            Next.js (App Router), React 19, TanStack Query y Table, Tailwind v4, Recharts, AI SDK
apps/api/            Node 22, Express 5, Helmet, AI SDK; capas http → agent → tools → data → domain
packages/contracts/  Esquemas Zod y tipos inferidos: la única fuente de verdad de lo que viaja
e2e/                 Playwright
infra/               Plantilla de AWS (Lambda con Function URL en streaming)
```

La dirección de dependencias del API (`domain` no importa nada del servicio; `http` es la única raíz
de composición) se hace cumplir con reglas de ESLint, no con buena voluntad.

### Un turno, paso a paso

1. El cliente manda el texto de la pregunta y un historial **solo de texto**.
2. Un planificador decide qué herramientas llamar y propone un `SurfaceSpec`: una lista plana de
   bloques de un catálogo cerrado, ligados a resultados por referencia (`d1`, `d2`) y sin cifras.
3. El servidor valida la propuesta, descarta lo inválido (y lo registra) e **hidrata** cada bloque
   con datos del repositorio. Lo que llega al cliente es un `Surface`.
4. El cliente lo pinta con un registro de componentes; la disposición la decide el cliente.

Hay dos planificadores detrás del mismo puerto: uno con modelo de lenguaje y uno por guion
(reglas por intención). El guion responde cuando no hay llave, y entra de respaldo si el modelo
falla o tarda más de 45 s; en ese caso la respuesta lo dice.

## Correrlo

Requiere Node 22 y pnpm 10.

```bash
pnpm install
pnpm dev          # API en :8787 y cliente en :3000
```

Sin configurar nada responde el guion. Para usar el modelo, copia `apps/api/.env.example` a
`apps/api/.env` y pon `LLM_PROVIDER=anthropic` y `ANTHROPIC_API_KEY`.

```bash
pnpm lint && pnpm check:tokens && pnpm typecheck && pnpm test && pnpm build
pnpm --filter @cartera/e2e e2e
```

## Decisiones

**Dos servicios bajo un dominio.** El cliente no tiene lógica de negocio ni llaves; consume un API
aparte y reescribe `/api/*` hacia él, así el navegador ve un solo origen y no hace falta CORS.
Consecuencia: cada uno se despliega y escala por separado, y el API corre en cualquier host de Node.

**Cifras fuera del modelo.** Un producto financiero no puede mostrar un monto inventado. Por eso hay
dos contratos (`SurfaceSpec` y `Surface`), referencias tipadas y la regla de dígitos. Una prueba de
invariante comprueba que todo número en pantalla existe en valores derivados de los datos.

**Catálogo cerrado y versionado.** El modelo no escribe HTML ni decide el layout: elige entre nueve
bloques. El prompt del sistema se genera del mismo catálogo que usa la validación, y el registro
del cliente no compila si le falta un bloque. Cada superficie lleva la versión del catálogo.

**Registro único de herramientas.** El modelo y el guion usan las mismas herramientas, con la misma
validación de entrada. Es también la base para exponerlas por MCP sin duplicar nada.

**El modelo propone y REST ejecuta.** Enviar un recordatorio es `POST /api/v1/reminders` con solo
identificadores: el servidor relee las facturas y arma el mensaje con la misma función que armó el
borrador. Hoy no hay base de datos, así que la idempotencia es determinista (el id se deriva de la
cabecera `Idempotency-Key`) y el envío es simulado con una línea de auditoría. Con base de datos
sería una tabla con llave única y el hash del cuerpo, detrás del mismo puerto `ReminderOutbox`.

**AI SDK de Vercel, fijado en la versión 6.** Deja el modelo a una variable de entorno y resuelve el
stream al cliente. La aprobación humana no usa la del SDK: es REST, por la regla 1. El puerto propio
es `runTurn`, así que cambiar de librería toca un archivo.

**En voz, la misma regla de cifras.** Un modelo de voz en tiempo real diría los montos por su
cuenta, y eso es justo lo que la regla 2 prohíbe. Aquí la explicación la redacta el servidor
(`POST /api/v1/narrations`): el cliente manda de cada bloque solo de dónde salió, nunca sus datos;
el servidor vuelve a consultar y arma cada frase dos veces desde el mismo valor. Lo que se oye va
redondeado y en palabras ("casi un millón setecientos mil pesos"; el "casi" lo decide el servidor,
que sabe hacia dónde redondeó) y el subtítulo lleva la cifra exacta de la pantalla. La voz tiene
dos orígenes para ese mismo texto. Con `TTS_PROVIDER=elevenlabs` el servidor manda cada frase ya
redactada a ElevenLabs y devuelve el audio dentro de la respuesta; sin proveedor, o si este falla,
habla el navegador. No existe una ruta que sintetice texto libre: las frases fijas de la llamada
viven en el contrato y el cliente pide solo cuál (`POST /api/v1/voice/phrases`). La llamada en tiempo
real usa ElevenLabs Agents: el proveedor pone los oídos, la voz y los turnos (se le interrumpe
hablando), y este servidor es su modelo (`/api/v1/voice/llm`, con el formato de Chat Completions y
un secreto compartido). A lo que la persona dice solo acusa recibo; la respuesta se arma en
pantalla y luego el cliente le pide explicarla, mandando de dónde salió cada bloque. Sin agente
configurado, o si el proveedor no responde, la llamada es por turnos con el navegador.

**Guardar el dato, no la imagen.** Una gráfica guardada es su bloque ya hidratado, con la consulta
que lo produjo y el día de sus datos. Lo leído del navegador se valida con el mismo esquema del
contrato, porque sobrevive a despliegues. Lo guardado nunca vuelve al servidor como dato.

**Lo que quedó fuera, y por dónde entra.** Autenticación y varias empresas entran por
`RequestContext` (`company_id` ya es el primer parámetro de herramientas y repositorio). Postgres
entra como otro adaptador de `PortfolioRepository`, que ya es asíncrono. El envío real entra por
`ReminderOutbox`. La explicación en voz hoy sale de plantillas: que la redacte un modelo pide antes
extender la regla de dígitos a cantidades dichas con palabras ("dos millones", "la mitad"). Trazas del
modelo y conciliación no están.

## El modelo, con números

Medido el 21 de diciembre de 2026 con esfuerzo de razonamiento bajo, sobre los cuatro flujos:

| Modelo            | Tiempo por turno | Tokens de entrada | Costo aproximado por turno |
| ----------------- | ---------------- | ----------------- | -------------------------- |
| Claude Opus 5.5   | 10 a 17 s        | 8,600 a 17,800    | 4 a 8 centavos de dólar    |
| Claude Sonnet 5.5 | 8 a 11 s         | 8,800 a 17,400    | 2 a 4 centavos             |
| Claude Haiku 5.5  | 4 a 12 s         | 12,600 a 13,600   | menos de 1 centavo         |

Los tres respondieron los cuatro flujos sin bloques descartados. El modelo se elige con `LLM_MODEL`;
por defecto es Sonnet, que en el API publicado responde una pregunta en unos cinco segundos a la
mitad del costo de Opus.

## Seguridad y límites

- La llave del modelo solo existe en el servidor. En AWS vive en SSM Parameter Store.
- Las herramientas del agente son de lectura; el historial que manda el cliente es solo texto.
- Por petición: tamaño del cuerpo, largo de la pregunta, número de consultas y 45 s por turno.
- Si la persona cierra la pestaña, se cancela la llamada al modelo.
- Un `POST` que venga de otro origen se rechaza.
- La explicación en voz no usa modelo. Por defecto el audio lo produce el navegador, sin costo. Con
  voz de proveedor, lo sintetizado es siempre texto del servidor, con tope de caracteres por
  petición y memoria de frases repetidas; el tope de gasto real es la cuota del plan del proveedor.
  El dictado lo transcribe el navegador de quien habla; el servidor recibe solo el texto que esa
  persona decidió enviar.
- El límite de frecuencia de la app es por instancia; el freno real es el tope de gasto de la llave.

Límites honestos: la cartera es generada (determinista, relativa a hoy), no hay cuentas de usuario,
el envío del recordatorio es simulado y el servidor no guarda nada entre visitas (el historial y
las gráficas guardadas viven en el navegador). El dictado depende del navegador y se
ofrece solo donde existe; sin voz de proveedor, la calidad de la voz es la que ese navegador tenga
en español.

## Diseño

La estética sigue la del sitio de Savio: neutros, un solo azul, títulos en una grotesca apretada y
casi sin sombras. Todos los valores viven en `apps/web/src/styles/tokens.css`, y `pnpm check:tokens`
falla si aparece un color literal en otro archivo. Dos desviaciones deliberadas, por contraste AA:
el texto de "Vencido" y el icono de "Pagado" son más oscuros que en la referencia. La fuente de
títulos es Inter Tight, de licencia abierta.

El movimiento se reparte en dos. Con [Motion](https://motion.dev) va lo que CSS no resuelve bien:
salidas (tarjeta de voz, cápsula de "detener", chips del historial, gráficas guardadas), alturas
que se abren y cierran para que nada brinque, el vuelo con resortes al guardar y cuatro iconos
animados. Se carga diferido (`LazyMotion` con `domAnimation`) y suma unos 16 KB gzip a la carga
inicial. Las entradas simples, la cascada de las respuestas y el dibujo de las gráficas se quedaron
en CSS porque ya funcionaban sin JavaScript extra; el panel de guardadas usa los atributos de
transición de Base UI. Todo respeta `prefers-reduced-motion`.

## Despliegue

- **Cliente:** Vercel, con `API_ORIGIN` apuntando al API.
- **API:** AWS Lambda con el Lambda Web Adapter y una Function URL en modo streaming. El mismo
  servidor Express corre sin cambios; lo único propio de AWS es `apps/api/src/lambda.ts`.

```bash
aws ssm put-parameter --name /cartera/anthropic-api-key --type SecureString --value "<llave>"
pnpm build:lambda
sam deploy --template-file infra/template.yaml --stack-name cartera-api --resolve-s3 \
  --capabilities CAPABILITY_IAM --parameter-overrides AllowedOrigins=https://<cliente>
```

La voz de proveedor es opcional. Para encenderla se guarda su llave en otro parámetro
(`/cartera/elevenlabs-api-key`) y se agregan al despliegue `TtsProvider=elevenlabs` y
`ElevenLabsVoiceId=<voz>`. Sin eso, el API manda texto y habla el navegador.

La llamada en tiempo real pide además un secreto en `/cartera/voice-agent-secret` y un agente,
que crea `node --env-file=apps/api/.env scripts/voice-agent.mjs https://<url-del-api>`; su id va
en `ElevenLabsAgentId`.

Elegí Lambda y no un contenedor siempre encendido porque el tráfico de una demo es esporádico:
escala a cero y no hay balanceador que mantener. Siguiente paso natural: desplegar desde GitHub
Actions con un rol OIDC, y CloudFront con WAF delante del API.

## Licencia

MIT.
