import { describe, expect, it } from 'vitest';
import { classifyUserMessage } from './realtime-messages';

describe('classifyUserMessage', () => {
  it('ignora lo vacío y las peticiones que el propio cliente le manda al agente', () => {
    expect(classifyUserMessage('   ')).toBe('ignore');
    expect(classifyUserMessage('{"cartera":"narrate","blocks":[]}')).toBe('ignore');
  });

  it('reconoce una despedida', () => {
    expect(classifyUserMessage('Gracias, eso es todo')).toBe('farewell');
  });

  it('lo demás es una pregunta', () => {
    expect(classifyUserMessage('¿Qué facturas vencen esta semana?')).toBe('question');
  });
});
