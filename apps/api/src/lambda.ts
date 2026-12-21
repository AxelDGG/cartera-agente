import { GetParameterCommand, SSMClient } from '@aws-sdk/client-ssm';

/**
 * Entrada para AWS Lambda (con Lambda Web Adapter). Lo único propio de AWS vive aquí: leer las
 * llaves de SSM Parameter Store al arrancar. Después levanta el mismo servidor que corre en
 * local; el resto del servicio no sabe en qué nube está.
 */
const SECRETS: ReadonlyArray<{ variable: string; parameter: string | undefined; needed: boolean }> =
  [
    {
      variable: 'ANTHROPIC_API_KEY',
      parameter: process.env.ANTHROPIC_API_KEY_PARAM,
      needed: true,
    },
    {
      variable: 'ELEVENLABS_API_KEY',
      parameter: process.env.ELEVENLABS_API_KEY_PARAM,
      // La llave de voz se lee si hay voz de proveedor o llamada en tiempo real.
      needed: process.env.TTS_PROVIDER === 'elevenlabs' || Boolean(process.env.ELEVENLABS_AGENT_ID),
    },
    {
      variable: 'VOICE_AGENT_SECRET',
      parameter: process.env.VOICE_AGENT_SECRET_PARAM,
      needed: Boolean(process.env.ELEVENLABS_AGENT_ID),
    },
  ];

const pending = SECRETS.filter(
  (secret) => secret.needed && secret.parameter && !process.env[secret.variable],
);

if (pending.length > 0) {
  const ssm = new SSMClient({});
  await Promise.all(
    pending.map(async ({ variable, parameter }) => {
      const response = await ssm.send(
        new GetParameterCommand({ Name: parameter, WithDecryption: true }),
      );
      const value = response.Parameter?.Value;
      if (value) process.env[variable] = value;
    }),
  );
}

await import('./server.js');
