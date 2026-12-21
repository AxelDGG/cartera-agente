import { ImageResponse } from 'next/og';
import { designToken } from '@/shared/lib/design-tokens';

// Icono de la pestaña: tres barras de gráfica, el mismo dibujo que vuela al guardar.
export const size = { width: 32, height: 32 };
export const contentType = 'image/png';

export default function Icon() {
  const white = designToken('on-brand');
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
        gap: 3,
        padding: '7px 7px',
        borderRadius: 8,
        background: designToken('brand'),
      }}
    >
      {[12, 18, 8].map((height, index) => (
        <div key={index} style={{ width: 4, height, borderRadius: 2, background: white }} />
      ))}
    </div>,
    size,
  );
}
