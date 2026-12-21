import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3000';

// En CI se prueba el build de producción (API con el guion, sin llave). En local se
// reutilizan los servidores de desarrollo que ya estén corriendo.
const script = process.env.CI ? 'start' : 'dev';
export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL,
    locale: 'es-MX',
    timezoneId: 'America/Mexico_City',
    trace: 'retain-on-failure',
    // En local usa el Chrome instalado; en CI, el Chromium que descarga Playwright.
    // E2E_CHANNEL fuerza un navegador (por ejemplo, para correr el modo CI en local).
    ...(process.env.CI && !process.env.E2E_CHANNEL
      ? {}
      : { channel: process.env.E2E_CHANNEL ?? 'chrome' }),
  },
  projects: [
    { name: 'movil', use: { ...devices['Pixel 7'], viewport: { width: 360, height: 740 } } },
    { name: 'escritorio', use: { viewport: { width: 1280, height: 800 } } },
  ],
  ...(process.env.E2E_BASE_URL
    ? {}
    : {
        webServer: [
          {
            command: `pnpm --filter @cartera/api ${script}`,
            url: 'http://localhost:8787/api/v1/health',
            reuseExistingServer: !process.env.CI,
            cwd: '..',
            // La batería hace unas veinte preguntas por minuto, justo el límite por defecto del
            // API: se sube aquí para que un reintento no falle por frecuencia.
            env: {
              LLM_PROVIDER: 'scripted',
              ALLOWED_ORIGINS: 'http://localhost:3000',
              RATE_LIMIT_PER_MINUTE: '200',
            },
          },
          {
            command: `pnpm --filter @cartera/web ${script}`,
            url: 'http://localhost:3000',
            reuseExistingServer: !process.env.CI,
            cwd: '..',
          },
        ],
      }),
});
