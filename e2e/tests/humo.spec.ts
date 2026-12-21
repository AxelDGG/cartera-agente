import { expect, test, type Page } from '@playwright/test';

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
});

test('la cobranza del mes muestra tendencia y antigüedad de saldos', async ({ page }, testInfo) => {
  await page.goto('/');
  await page.getByRole('button', { name: '¿Cómo va mi cobranza contra el mes pasado?' }).click();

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
  await page.getByRole('button', { name: '¿Qué facturas vencen esta semana?' }).click();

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
