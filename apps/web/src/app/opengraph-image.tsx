import { ImageResponse } from 'next/og';
import { designToken } from '@/shared/lib/design-tokens';

// Vista previa del enlace (WhatsApp, Slack, correo). Se genera al construir: no depende de la
// petición. Las barras son un dibujo, no datos: la imagen no lleva cifras.
export const alt =
  'Cartera: pregúntale a tu cartera por cobrar y recibe indicadores, tablas y gráficas.';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

const BARS = [0.92, 0.74, 0.6, 0.42, 0.38];

export default function Image() {
  const ink = designToken('ink-2');
  const muted = designToken('muted');
  const brand = designToken('brand');
  const soft = designToken('brand-soft');
  const soft2 = designToken('brand-soft-2');
  const line = designToken('line');
  const surface = designToken('surface');

  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '64px 72px',
        background: `linear-gradient(135deg, ${soft} 0%, ${surface} 70%)`,
        color: ink,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, fontSize: 30 }}>
        <span style={{ fontWeight: 600 }}>Cartera</span>
        <span
          style={{
            fontSize: 20,
            color: brand,
            background: soft2,
            padding: '4px 14px',
            borderRadius: 999,
          }}
        >
          Demo
        </span>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 56 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20, width: 640 }}>
          <div style={{ fontSize: 76, lineHeight: 1.02, letterSpacing: -2.5 }}>
            Pregúntale a tu cartera.
          </div>
          <div style={{ fontSize: 30, lineHeight: 1.35, color: muted }}>
            La respuesta llega armada: indicadores, tablas y gráficas. Tú apruebas cada acción.
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 18,
            width: 360,
            padding: 28,
            borderRadius: 24,
            background: surface,
            border: `2px solid ${line}`,
          }}
        >
          <div style={{ fontSize: 22, color: ink }}>Saldo por cliente</div>
          {BARS.map((width, index) => (
            <div key={index} style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div style={{ width: 70, height: 12, borderRadius: 6, background: line }} />
              <div
                style={{
                  width: Math.round(220 * width),
                  height: 22,
                  borderRadius: 6,
                  background: brand,
                }}
              />
            </div>
          ))}
        </div>
      </div>

      <div style={{ fontSize: 22, color: muted }}>
        Demo independiente · datos ficticios · Next.js, AWS Lambda, Claude y ElevenLabs
      </div>
    </div>,
    size,
  );
}
