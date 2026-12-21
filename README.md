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

Tres reglas sostienen todo lo demás:

1. **Tú apruebas.** El agente propone. Nada con efecto ocurre sin un clic, y ese clic va por REST,
   fuera del agente. El modelo no tiene herramientas de escritura.
2. **Las cifras no pasan por el modelo.** El modelo elige bloques y consultas; los números los pone
   el servidor desde los datos. El modelo no puede escribir dígitos: cita cifras con marcadores
   (`{{d1.total_overdue}}`) que resuelve el servidor, y un texto con dígitos sueltos se descarta.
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

**Lo que quedó fuera, y por dónde entra.** Autenticación y varias empresas entran por
`RequestContext` (`company_id` ya es el primer parámetro de herramientas y repositorio). Postgres
entra como otro adaptador de `PortfolioRepository`, que ya es asíncrono. El envío real entra por
`ReminderOutbox`. Trazas del modelo, conciliación y voz no están.

## El modelo, con números

Medido el 21 de diciembre de 2026 con esfuerzo de razonamiento bajo, sobre los cuatro flujos:

| Modelo            | Tiempo por turno | Tokens de entrada | Costo aproximado por turno |
| ----------------- | ---------------- | ----------------- | -------------------------- |
| Claude Opus 5.5   | 10 a 17 s        | 8,600 a 17,800    | 4 a 8 centavos de dólar    |
| Claude Sonnet 5.5 | 8 a 11 s         | 8,800 a 17,400    | 2 a 4 centavos             |
| Claude Haiku 5.5  | 4 a 12 s         | 12,600 a 13,600   | menos de 1 centavo         |

Los tres respondieron los cuatro flujos sin bloques descartados. El modelo se elige con `LLM_MODEL`.

## Seguridad y límites

- La llave del modelo solo existe en el servidor. En AWS vive en SSM Parameter Store.
- Las herramientas del agente son de lectura; el historial que manda el cliente es solo texto.
- Por petición: tamaño del cuerpo, largo de la pregunta, número de consultas y 45 s por turno.
- Si la persona cierra la pestaña, se cancela la llamada al modelo.
- Un `POST` que venga de otro origen se rechaza.
- El límite de frecuencia de la app es por instancia; el freno real es el tope de gasto de la llave.

Límites honestos: la cartera es generada (determinista, relativa a hoy), no hay cuentas de usuario,
el envío del recordatorio es simulado y nada persiste entre visitas.

## Diseño

La estética sigue la del sitio de Savio: neutros, un solo azul, títulos en una grotesca apretada y
casi sin sombras. Todos los valores viven en `apps/web/src/styles/tokens.css`, y `pnpm check:tokens`
falla si aparece un color literal en otro archivo. Dos desviaciones deliberadas, por contraste AA:
el texto de "Vencido" y el icono de "Pagado" son más oscuros que en la referencia. La fuente de
títulos es Inter Tight, de licencia abierta.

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

Elegí Lambda y no un contenedor siempre encendido porque el tráfico de una demo es esporádico:
escala a cero y no hay balanceador que mantener. Siguiente paso natural: desplegar desde GitHub
Actions con un rol OIDC, y CloudFront con WAF delante del API.

## Licencia

MIT.
