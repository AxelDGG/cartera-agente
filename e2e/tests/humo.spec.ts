import { expect, test, type Page } from '@playwright/test';

/** Día de los datos según el servidor, para comparar nombres de archivo. */
async function asOf(page: Page): Promise<string> {
  const response = await page.request.get('/api/v1/portfolio/summary');
  return ((await response.json()) as { as_of: string }).as_of;
}

async function expectNoOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, 'la página no debe desbordar a lo ancho').toBeLessThanOrEqual(0);
}

test('la página carga con indicadores, la leyenda de demo y sin errores de consola', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });

  await page.goto('/');

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pregúntale a tu cartera.');
  await expect(page.locator('html')).toHaveAttribute('lang', 'es-MX');
  await expect(page.getByText('No es un producto de Savio.')).toBeVisible();

  const indicators = page.getByRole('region', { name: 'Indicadores de tu cartera' });
  await expect(indicators.getByText('Cartera total')).toBeVisible();
  await expect(indicators.getByText(/^\$[\d,]+$/).first()).toBeVisible();

  await expectNoOverflow(page);
  expect(errors).toEqual([]);
});

test('¿Quién me debe más? arma indicadores, gráfica y tabla', async ({ page }, testInfo) => {
  await page.goto('/');
  await page.getByRole('button', { name: '¿Quién me debe más?' }).click();

  const answer = page.getByRole('region', { name: 'Quién te debe más' });
  await expect(answer.getByText('Mayor deudor')).toBeVisible();
  await expect(answer.getByRole('img', { name: /Barras con el saldo/ })).toBeVisible();
  await expect(answer.getByRole('table')).toBeVisible();
  await expect(page.getByText('Respuesta en modo guion')).toBeVisible();

  await expectNoOverflow(page);
  await page.screenshot({ path: testInfo.outputPath('deudores.png'), fullPage: true });

  // La gráfica se puede llevar como imagen: en escritorio se descarga con nombre legible y la
  // fecha de los datos; en un teléfono sale por la hoja de compartir del sistema.
  const button = answer.getByRole('button', { name: 'Descargar imagen: Saldo por cliente' });
  const touch = await page.evaluate(() => window.matchMedia('(pointer: coarse)').matches);
  if (touch) {
    await page.evaluate(() => {
      const shared: string[] = [];
      Object.assign(window, { __shared: shared });
      navigator.canShare = () => true;
      navigator.share = async (data) => {
        shared.push(...(data?.files ?? []).map((file) => `${file.name}|${file.type}`));
      };
    });
    await button.click();
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __shared: string[] }).__shared))
      .toEqual([
        'saldo-por-cliente-2026-12-21.png|image/png'.replace('2026-12-21', await asOf(page)),
      ]);
  } else {
    const [download] = await Promise.all([page.waitForEvent('download'), button.click()]);
    expect(download.suggestedFilename()).toMatch(/^saldo-por-cliente-\d{4}-\d{2}-\d{2}\.png$/);
  }
});

test('la cobranza del mes muestra tendencia y antigüedad de saldos', async ({ page }, testInfo) => {
  await page.goto('/');
  await page.getByRole('button', { name: '¿Cómo va mi cobranza?' }).click();

  const answer = page.getByRole('region', { name: 'Cómo va tu cobranza' });
  await expect(answer.getByRole('img', { name: /cobrado y lo facturado/ })).toBeVisible();
  await expect(answer.getByRole('img', { name: /días de atraso/ })).toBeVisible();

  await expectNoOverflow(page);
  await page.screenshot({ path: testInfo.outputPath('cobranza.png'), fullPage: true });
});

test('de "vencen esta semana" a un recordatorio aprobado por la persona', async ({
  page,
}, testInfo) => {
  await page.goto('/');
  await page.getByRole('button', { name: '¿Qué vence esta semana?' }).click();

  const table = page.getByRole('region', { name: 'Lo que vence esta semana' }).getByRole('table');
  await expect(table).toBeVisible();
  await expectNoOverflow(page);
  await page.screenshot({ path: testInfo.outputPath('vencen.png'), fullPage: true });

  // La acción por fila lanza otro turno: el agente prepara el borrador.
  await table
    .getByRole('button', { name: /Preparar recordatorio para/ })
    .first()
    .click();

  const draft = page.getByRole('region', { name: 'Recordatorio listo para tu aprobación' });
  await expect(draft.getByText('Requiere tu aprobación')).toBeVisible();

  // Nada se envía sin confirmar.
  await draft.getByRole('button', { name: 'Enviar recordatorio' }).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog.getByText('¿Enviar el recordatorio?')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('confirmar.png') });

  const created = page.waitForResponse(
    (response) => response.url().endsWith('/api/v1/reminders') && response.status() === 201,
  );
  await dialog.getByRole('button', { name: 'Sí, enviar' }).click();
  await created;

  await expect(dialog).toBeHidden();
  await expect(draft.getByText(/Recordatorio enviado/)).toBeVisible();
  await expect(draft.getByRole('button', { name: 'Enviar recordatorio' })).toHaveCount(0);

  await expectNoOverflow(page);
  await page.screenshot({ path: testInfo.outputPath('enviado.png'), fullPage: true });
});

test('las preguntas escritas quedan en el historial y las sugerencias no se repiten ahí', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByRole('list', { name: 'Tu historial' })).toHaveCount(0);

  await page.getByRole('button', { name: '¿Quién me debe más?' }).click();
  await expect(page.getByRole('region', { name: 'Quién te debe más' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Tu historial' })).toHaveCount(0);

  await page.getByLabel('Pregúntale a tu cartera').fill('Muéstrame la cartera vencida');
  await page.getByRole('button', { name: 'Enviar pregunta' }).click();
  await expect(page.getByRole('region', { name: 'Tu cartera vencida' })).toBeVisible();

  const history = page.getByRole('list', { name: 'Tu historial' });
  await expect(history.getByRole('button', { name: 'Muéstrame la cartera vencida' })).toBeVisible();

  // El historial vive en el navegador: sigue ahí al recargar y se puede borrar.
  await page.reload();
  await expect(history.getByRole('button', { name: 'Muéstrame la cartera vencida' })).toBeVisible();
  await page.getByRole('button', { name: 'Borrar' }).click();
  await expect(history).toHaveCount(0);
  await expectNoOverflow(page);
});

test('una gráfica guardada queda en Guardadas, sobrevive a recargar y se puede quitar', async ({
  page,
}) => {
  // Con movimiento reducido no hay vuelo de captura: solo el aviso y el contador.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const opener = page.getByRole('button', { name: /^Guardadas:/ });
  await expect(opener).toHaveAccessibleName('Guardadas: 0 gráficas');

  await page.getByRole('button', { name: '¿Quién me debe más?' }).click();
  const save = page.getByRole('button', { name: 'Guardar gráfica: Saldo por cliente' });
  await expect(save).toHaveAttribute('aria-pressed', 'false');
  await save.click();

  await expect(save).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Gráfica guardada.')).toBeVisible();
  await expect(opener).toHaveAccessibleName('Guardadas: 1 gráfica');
  await expect(page.locator('[data-capture-flight]')).toHaveCount(0);

  // Vive en el navegador: sigue ahí al recargar, con la pregunta que la originó.
  await page.reload();
  await expect(opener).toHaveAccessibleName('Guardadas: 1 gráfica');
  await opener.click();
  const panel = page.getByRole('dialog', { name: 'Guardadas' });
  await expect(panel.getByRole('img', { name: /Barras con el saldo/ })).toBeVisible();
  await expect(panel.getByText('«¿Quién me debe más?»')).toBeVisible();
  await expect(panel.getByText(/datos al \d+ \w+ \d{4}/)).toBeVisible();
  await expectNoOverflow(page);

  await panel.getByRole('button', { name: 'Quitar de guardadas: Saldo por cliente' }).click();
  await expect(panel.getByText('Todavía no guardas ninguna gráfica.')).toBeVisible();
  await panel.getByRole('button', { name: 'Cerrar guardadas' }).click();
  await expect(opener).toHaveAccessibleName('Guardadas: 0 gráficas');
});

test('el panel de stack muestra el diagrama, resalta cada camino y se cierra', async ({
  page,
}, testInfo) => {
  await page.goto('/');
  const opener = page.getByRole('button', { name: 'Stack', exact: true });
  await opener.click();

  const panel = page.getByRole('dialog', { name: 'Cómo está hecha' });
  await expect(panel).toBeVisible();
  const diagram = panel.getByRole('figure', { name: 'Diagrama de arquitectura de la demo' });
  await expect(diagram).toBeVisible();
  // El dibujo completo solo cabe en pantalla ancha; en teléfono los pasos hacen de diagrama.
  const wide = (page.viewportSize()?.width ?? 0) >= 1024;
  await expect(diagram.getByRole('img', { name: /Diagrama del camino «Pregunta»/ })).toBeVisible({
    visible: wide,
  });

  const steps = diagram.getByRole('list', { name: 'Paso a paso: Pregunta' });
  await expect(steps.getByRole('listitem')).toHaveCount(8);
  await expect(steps.getByText(/No escribe cifras/)).toBeVisible();
  await expectNoOverflow(page);

  // La acción con efecto va por REST, fuera del agente; la voz no usa modelo.
  await diagram.getByRole('tab', { name: 'Acción aprobada' }).click();
  await expect(
    diagram
      .getByRole('list', { name: 'Paso a paso: Acción aprobada' })
      .getByText('POST /api/v1/reminders'),
  ).toBeVisible();
  await diagram.getByRole('tab', { name: 'Voz' }).click();
  await expect(
    diagram.getByRole('list', { name: 'Paso a paso: Voz' }).getByText(/sin modelo/),
  ).toBeVisible();

  await expect(panel.getByRole('region', { name: 'Cliente' }).getByText('16.5.3')).toBeVisible();
  await expectNoOverflow(page);
  await page.screenshot({ path: testInfo.outputPath('stack.png') });

  await panel.getByRole('button', { name: 'Cerrar stack' }).click();
  await expect(panel).toBeHidden();
  await expect(opener).toBeFocused();
  await expectNoOverflow(page);
});

/** Reconocimiento de voz simulado: cada vez que se inicia, "oye" la siguiente frase de la lista. */
async function fakeSpeechRecognition(page: Page, phrases: string[]) {
  await page.addInitScript((queue) => {
    class FakeRecognition {
      lang = '';
      onresult: ((event: unknown) => void) | null = null;
      onerror: ((event: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        const phrase = queue.shift();
        if (phrase === undefined) return; // se queda escuchando
        const emit = (transcript: string) => this.onresult?.({ results: [[{ transcript }]] });
        setTimeout(() => emit(phrase.slice(0, Math.ceil(phrase.length / 2))), 60);
        setTimeout(() => emit(phrase), 140);
        setTimeout(() => this.onend?.(), 200);
      }
      stop() {
        this.onend?.();
      }
      abort() {
        this.onerror?.({ error: 'aborted' });
        this.onend?.();
      }
    }
    Object.assign(window, { SpeechRecognition: FakeRecognition });
  }, phrases);
}

/** Voz simulada: registra lo que se manda decir y avisa que terminó. */
async function fakeSpeechSynthesis(page: Page) {
  await page.addInitScript(() => {
    // Algunos navegadores sin interfaz no traen la clase: la prueba no depende de eso.
    if (!('SpeechSynthesisUtterance' in window)) {
      class Utterance {
        constructor(readonly text: string) {}
      }
      Object.assign(window, { SpeechSynthesisUtterance: Utterance });
    }
    const spoken: string[] = [];
    let current: SpeechSynthesisUtterance | null = null;
    const fake = {
      getVoices: () => [],
      addEventListener() {},
      removeEventListener() {},
      cancel() {
        const utterance = current;
        current = null;
        utterance?.onerror?.({ error: 'interrupted' } as SpeechSynthesisErrorEvent);
      },
      speak(utterance: SpeechSynthesisUtterance) {
        spoken.push(utterance.text);
        current = utterance;
        setTimeout(() => {
          if (current !== utterance) return;
          utterance.onstart?.({} as SpeechSynthesisEvent);
          setTimeout(() => {
            if (current !== utterance) return;
            current = null;
            utterance.onend?.({} as SpeechSynthesisEvent);
          }, 250);
        }, 20);
      },
    };
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, get: () => fake });
    Object.assign(window, { __spoken: spoken });
  });
}

const spokenTexts = (page: Page) =>
  page.evaluate(() => (window as unknown as { __spoken: string[] }).__spoken);

test('el dictado escribe la pregunta y no la envía hasta que la persona decide', async ({
  page,
}) => {
  await fakeSpeechRecognition(page, ['¿Quién me debe más?']);
  await page.goto('/');

  const field = page.getByLabel('Pregúntale a tu cartera');
  await field.fill('Oye,');
  await page.getByRole('button', { name: 'Dictar pregunta' }).click();

  // Lo dictado se agrega a lo ya escrito y queda en el campo para revisarlo.
  await expect(field).toHaveValue('Oye, ¿Quién me debe más?');
  await expect(field).toBeFocused();
  await expect(page.getByRole('region', { name: 'Quién te debe más' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Enviar pregunta' }).click();
  await expect(page.getByRole('region', { name: 'Quién te debe más' })).toBeVisible();
});

test('"Escuchar explicación" dice la respuesta con cifras en palabras y subtítulos exactos', async ({
  page,
}) => {
  await fakeSpeechSynthesis(page);
  await page.goto('/');
  await page.getByRole('button', { name: '¿Quién me debe más?' }).click();
  await expect(page.getByRole('region', { name: 'Quién te debe más' })).toBeVisible();

  await page.getByRole('button', { name: 'Escuchar explicación' }).click();
  const card = page.getByRole('region', { name: 'Explicación en voz' });
  // El subtítulo lleva la cifra exacta, la misma que la pantalla.
  await expect(card.getByText(/Quien más te debe es .+, con \$[\d,]+\./)).toBeVisible();
  await expectNoOverflow(page);

  // Al terminar de hablar, la tarjeta se cierra sola.
  await expect(card).toBeHidden({ timeout: 15_000 });
  const spoken = await spokenTexts(page);
  expect(spoken.length).toBeGreaterThan(1);
  expect(spoken[0]).toMatch(/^Quien más te debe es /);
  // Lo que se oye va en palabras: ninguna cifra con dígitos.
  for (const text of spoken) expect(text).not.toMatch(/\d/);
});

test('con voz de proveedor suena el audio que manda el servidor, no la voz del navegador', async ({
  page,
}) => {
  await fakeSpeechSynthesis(page);
  // El reproductor se simula: registra qué se le pidió sonar y avisa que terminó.
  await page.addInitScript(() => {
    const played: string[] = [];
    Object.assign(window, { __played: played });
    HTMLMediaElement.prototype.play = function play(this: HTMLMediaElement) {
      if (this.src.startsWith('data:audio/mpeg')) played.push(this.src.slice(0, 40));
      // El audio de la prueba no es un MP3 real: sin esto el elemento avisaría un error de
      // formato y la app, con razón, caería a la voz del navegador.
      this.onerror = null;
      setTimeout(() => this.onended?.(new Event('ended')), 150);
      return Promise.resolve();
    };
  });
  // El API de pruebas no tiene proveedor: aquí se hace pasar por uno que sí manda audio.
  await page.route('**/api/v1/health', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), voice_mode: 'provider' } });
  });
  await page.route('**/api/v1/narrations', async (route) => {
    const response = await route.fetch();
    const narration = (await response.json()) as { segments: Array<Record<string, unknown>> };
    await route.fulfill({
      response,
      json: {
        ...narration,
        voice: 'provider',
        segments: narration.segments.map((segment) => ({
          ...segment,
          audio: { media_type: 'audio/mpeg', base64: 'AQID' },
        })),
      },
    });
  });

  await page.goto('/');
  await page.getByRole('button', { name: '¿Quién me debe más?' }).click();
  await page.getByRole('button', { name: 'Escuchar explicación' }).click();
  const card = page.getByRole('region', { name: 'Explicación en voz' });
  await expect(card.getByText(/Quien más te debe es /)).toBeVisible();
  await expect(card).toBeHidden({ timeout: 15_000 });

  const played = await page.evaluate(() => (window as unknown as { __played: string[] }).__played);
  expect(played.length).toBeGreaterThan(1);
  expect(await spokenTexts(page)).toEqual([]);
});

test('la llamada saluda, escucha la pregunta, arma la respuesta y la explica', async ({ page }) => {
  await fakeSpeechRecognition(page, ['¿Quién me debe más?']);
  await fakeSpeechSynthesis(page);
  await page.goto('/');

  await page.getByRole('button', { name: 'Llamar al agente' }).click();
  const call = page.getByRole('region', { name: 'Llamada con el agente' });
  await expect(call.getByText(/Hola, soy el agente de tu cartera/)).toBeVisible();

  // Tras el saludo escucha; la pregunta dictada se manda como cualquier otra y arma su respuesta.
  await expect(page.getByRole('region', { name: 'Quién te debe más' })).toBeVisible({
    timeout: 15_000,
  });
  await expect(call.getByText(/Quien más te debe es /)).toBeVisible({ timeout: 15_000 });

  // Es por turnos: al terminar de explicar vuelve a escuchar, y se cuelga con un botón.
  await expect(call.getByText('Te escucho')).toBeVisible({ timeout: 15_000 });
  await call.getByRole('button', { name: 'Colgar' }).click();
  await expect(call).toBeHidden();

  const spoken = await spokenTexts(page);
  expect(spoken[0]).toMatch(/^Hola, soy el agente/);
  for (const text of spoken) expect(text).not.toMatch(/\d/);
  // La pregunta hecha en la llamada queda en el historial, como una escrita.
  await expect(
    page
      .getByRole('list', { name: 'Tu historial' })
      .getByRole('button', { name: '¿Quién me debe más?' }),
  ).toHaveCount(0); // es también una sugerencia: no se repite en el historial
});

test('si la llamada en tiempo real no está disponible, cae a la llamada por turnos', async ({
  page,
}) => {
  await fakeSpeechRecognition(page, []);
  await fakeSpeechSynthesis(page);
  // El API de pruebas no tiene agente de voz: aquí dice que sí, pero el proveedor no responde.
  await page.route('**/api/v1/health', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), call_mode: 'realtime' } });
  });
  let asked = false;
  await page.route('**/api/v1/voice/sessions', async (route) => {
    asked = true;
    await route.fulfill({
      status: 503,
      json: {
        error: 'La llamada en tiempo real no está disponible.',
        errorCode: 'voice-unavailable',
      },
    });
  });

  await page.goto('/');
  await page.getByRole('button', { name: 'Llamar al agente' }).click();

  const call = page.getByRole('region', { name: 'Llamada con el agente' });
  await expect(call.getByText(/Hola, soy el agente de tu cartera/)).toBeVisible();
  expect(asked).toBe(true);
  // Es la llamada por turnos: tiene sus botones de turno.
  await expect(call.getByText('Te escucho')).toBeVisible({ timeout: 15_000 });
  await expect(call.getByRole('button', { name: 'Listo, ya pregunté' })).toBeVisible();
  await call.getByRole('button', { name: 'Colgar' }).click();
  await expect(call).toBeHidden();
});
