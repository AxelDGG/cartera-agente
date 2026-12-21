// Crea o actualiza el agente de voz de ElevenLabs que usa la llamada en tiempo real.
//
//   node --env-file=apps/api/.env scripts/voice-agent.mjs https://<url-del-api>
//
// Lee del entorno ELEVENLABS_API_KEY, ELEVENLABS_VOICE_ID y VOICE_AGENT_SECRET, y opcional
// ELEVENLABS_AGENT_ID (si existe, actualiza ese agente en vez de crear otro). Imprime el id del
// agente; nunca imprime llaves ni secretos.
import { VOICE_PHRASES } from '../packages/contracts/dist/index.js';

const API = 'https://api.elevenlabs.io/v1';
const SECRET_NAME = 'cartera-voice-agent-secret';

const apiUrl = process.argv[2]?.replace(/\/+$/, '');
const {
  ELEVENLABS_API_KEY: key,
  ELEVENLABS_VOICE_ID: voiceId,
  VOICE_AGENT_SECRET: secret,
} = process.env;
const agentId = process.env.ELEVENLABS_AGENT_ID;

if (!apiUrl?.startsWith('https://') || !key || !voiceId || !secret) {
  console.error(
    'Uso: node --env-file=apps/api/.env scripts/voice-agent.mjs https://<url-del-api>\n' +
      'Requiere ELEVENLABS_API_KEY, ELEVENLABS_VOICE_ID y VOICE_AGENT_SECRET en el entorno.',
  );
  process.exit(1);
}

async function call(method, path, body) {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: { 'xi-api-key': key, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = payload?.detail;
    const reason =
      typeof detail === 'object' && detail && !Array.isArray(detail)
        ? `${detail.status ?? ''} ${detail.message ?? ''}`.trim()
        : JSON.stringify(detail ?? payload).slice(0, 600);
    throw new Error(`${method} ${path} → ${response.status}: ${reason}`);
  }
  return payload;
}

// El secreto con el que el agente se identifica ante nuestro API vive en ElevenLabs como secreto
// del espacio de trabajo; aquí solo viaja una vez, al crearlo.
const { secrets = [] } = await call('GET', '/convai/secrets');
const existing = secrets.find((item) => item.name === SECRET_NAME);
const secretId =
  existing?.secret_id ??
  (await call('POST', '/convai/secrets', { type: 'new', name: SECRET_NAME, value: secret }))
    .secret_id;

const config = {
  name: 'Cartera · llamada',
  conversation_config: {
    agent: {
      language: 'es',
      first_message: VOICE_PHRASES.greeting,
      prompt: {
        // Nuestro servidor no usa este texto: es el modelo y decide qué decir. Queda por claridad.
        prompt:
          'Eres el agente de voz de Cartera. Tus respuestas las redacta el servidor de Cartera.',
        llm: 'custom-llm',
        custom_llm: {
          url: `${apiUrl}/api/v1/voice/llm/v1/chat/completions`,
          model_id: 'cartera-narrator',
          api_key: { secret_id: secretId },
        },
      },
    },
    tts: { voice_id: voiceId, model_id: 'eleven_flash_v2_5' },
    // Armar una respuesta en pantalla toma unos segundos: el agente no debe apurar a la persona.
    turn: { turn_timeout: 15 },
    conversation: { max_duration_seconds: 180 },
  },
  // Privado: solo se abre con una credencial de corta vida que emite nuestro API.
  platform_settings: { auth: { enable_auth: true } },
};

const result = agentId
  ? await call('PATCH', `/convai/agents/${encodeURIComponent(agentId)}`, config)
  : await call('POST', '/convai/agents/create', config);

console.log(`Agente ${agentId ? 'actualizado' : 'creado'}: ${result.agent_id ?? agentId}`);
