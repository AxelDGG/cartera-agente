import { GetParameterCommand, SSMClient } from '@aws-sdk/client-ssm';

/**
 * Entrada para AWS Lambda (con Lambda Web Adapter). Lo único propio de AWS vive aquí: leer la
 * llave del modelo de SSM Parameter Store al arrancar. Después levanta el mismo servidor que
 * corre en local; el resto del servicio no sabe en qué nube está.
 */
const parameterName = process.env.ANTHROPIC_API_KEY_PARAM;

if (parameterName && !process.env.ANTHROPIC_API_KEY) {
  const response = await new SSMClient({}).send(
    new GetParameterCommand({ Name: parameterName, WithDecryption: true }),
  );
  const value = response.Parameter?.Value;
  if (value) process.env.ANTHROPIC_API_KEY = value;
}

await import('./server.js');
