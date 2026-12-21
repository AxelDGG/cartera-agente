// Archivo aparte a propósito: el `import()` de `motion-provider.tsx` lo vuelve un chunk que se
// baja después del primer pintado. `domAnimation` trae animaciones, variantes y salidas; nada
// de esta página usa arrastre ni animaciones de layout, que pesan más.
export { domAnimation as default } from 'motion/react';
