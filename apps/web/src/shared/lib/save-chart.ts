/**
 * Guarda una gráfica como PNG. Las gráficas son SVG que dependen de las hojas de estilo de la
 * página (colores por variables CSS, fuente web), así que antes de dibujarlas en un lienzo se
 * resuelven los estilos calculados y se incrusta la fuente: la imagen sale igual que en pantalla.
 */

const STYLE_PROPERTIES = [
  'fill',
  'fill-opacity',
  'stroke',
  'stroke-width',
  'stroke-dasharray',
  'stroke-linecap',
  'stroke-linejoin',
  'opacity',
  'font-family',
  'font-size',
  'font-weight',
  'letter-spacing',
  'text-anchor',
] as const;

const PADDING = 24;
const TITLE_HEIGHT = 40;
const FOOTER_HEIGHT = 28;
/** La imagen sale al menos a este ancho, aunque la gráfica se vea en un teléfono. */
const MIN_OUTPUT_WIDTH = 1200;
/** Tiempo que la descarga conserva su URL: revocarla de inmediato la cancela en algunos navegadores. */
const REVOKE_AFTER_MS = 10_000;

/** `Saldo por cliente` + `2026-12-21` → `saldo-por-cliente-2026-12-21.png`. */
export function chartFileName(title: string, date: string): string {
  const slug = title
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${slug || 'grafica'}-${date}.png`;
}

function inlineStyles(source: Element, target: Element): void {
  const computed = getComputedStyle(source);
  for (const property of STYLE_PROPERTIES) {
    const value = computed.getPropertyValue(property);
    if (value) (target as SVGElement).style.setProperty(property, value);
  }
  for (let index = 0; index < source.children.length; index += 1) {
    const sourceChild = source.children[index];
    const targetChild = target.children[index];
    if (sourceChild && targetChild) inlineStyles(sourceChild, targetChild);
  }
}

async function toDataUrl(url: string): Promise<string> {
  const blob = await (await fetch(url)).blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** Reglas `@font-face` de la familia en uso (subconjunto latino), con el archivo incrustado. */
async function embeddedFontCss(fontFamily: string): Promise<string> {
  const family = fontFamily
    .split(',')[0]
    ?.trim()
    .replace(/^["']|["']$/g, '');
  if (!family) return '';
  const rules: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    let cssRules: CSSRuleList;
    try {
      cssRules = sheet.cssRules;
    } catch {
      continue; // hoja de otro origen
    }
    for (const rule of Array.from(cssRules)) {
      if (!(rule instanceof CSSFontFaceRule)) continue;
      const name = rule.style.getPropertyValue('font-family').replace(/["']/g, '').trim();
      const range = rule.style.getPropertyValue('unicode-range');
      if (name !== family || (range && !/U\+0{0,3}0?-0{0,2}FF/i.test(range))) continue;
      const source = /url\(["']?([^"')]+)["']?\)/.exec(rule.style.getPropertyValue('src'))?.[1];
      if (!source) continue;
      const data = await toDataUrl(new URL(source, sheet.href ?? location.href).href);
      rules.push(
        `@font-face{font-family:"${family}";font-weight:${rule.style.getPropertyValue('font-weight') || '400'};src:url(${data})}`,
      );
    }
  }
  return rules.join('');
}

const escapeXml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('No se pudo dibujar la gráfica.'));
    image.src = url;
  });
}

/**
 * En teléfonos la imagen se entrega por la hoja de compartir del sistema: descargar un `blob:`
 * es poco fiable ahí y dentro de los navegadores de otras apps. En escritorio se descarga.
 */
async function deliver(blob: Blob, fileName: string, title: string): Promise<void> {
  const file = new File([blob], fileName, { type: 'image/png' });
  const touch = window.matchMedia('(pointer: coarse)').matches;
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title });
      return;
    } catch (error) {
      // Quien cierra la hoja de compartir no quiere además una descarga.
      if (error instanceof DOMException && error.name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS);
}

export interface SaveChartOptions {
  readonly title: string;
  readonly footnote: string;
  readonly fileName: string;
}

export async function saveChartAsPng(container: HTMLElement, options: SaveChartOptions) {
  const svg = container.querySelector('svg');
  if (!svg) throw new Error('La gráfica todavía no está lista.');

  const { width, height } = svg.getBoundingClientRect();
  const clone = svg.cloneNode(true) as SVGSVGElement;
  inlineStyles(svg, clone);
  // La gráfica se dibuja al 100 % de su contenedor; el clon lleva medidas fijas.
  clone.style.removeProperty('width');
  clone.style.removeProperty('height');
  clone.setAttribute('width', String(width));
  clone.setAttribute('height', String(height));
  clone.setAttribute('x', String(PADDING));
  clone.setAttribute('y', String(PADDING + TITLE_HEIGHT));

  const page = getComputedStyle(document.body);
  const root = getComputedStyle(document.documentElement);
  const fontFamily = page.fontFamily;
  const ink = root.getPropertyValue('--ink-2').trim();
  const muted = root.getPropertyValue('--muted-fg').trim();
  const background = root.getPropertyValue('--surface').trim();
  const fontCss = await embeddedFontCss(fontFamily).catch(() => '');

  const totalWidth = width + PADDING * 2;
  const totalHeight = height + PADDING * 2 + TITLE_HEIGHT + FOOTER_HEIGHT;
  const text = `font-family:${fontFamily.replace(/"/g, "'")}`;
  const markup =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="${totalHeight}" viewBox="0 0 ${totalWidth} ${totalHeight}">` +
    `<style>${fontCss}</style>` +
    `<rect width="100%" height="100%" fill="${background}"/>` +
    `<text x="${PADDING}" y="${PADDING + 18}" style="${text};font-size:18px;font-weight:500" fill="${ink}">${escapeXml(options.title)}</text>` +
    new XMLSerializer().serializeToString(clone) +
    `<text x="${PADDING}" y="${totalHeight - PADDING + 4}" style="${text};font-size:12px" fill="${muted}">${escapeXml(options.footnote)}</text>` +
    `</svg>`;

  const svgUrl = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const image = await loadImage(svgUrl);
    // Asegura que la fuente incrustada ya esté lista antes de dibujar.
    await image.decode?.().catch(() => undefined);
    const scale = Math.max(2, MIN_OUTPUT_WIDTH / totalWidth);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(totalWidth * scale);
    canvas.height = Math.round(totalHeight * scale);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('El navegador no permite generar la imagen.');
    context.scale(scale, scale);
    context.drawImage(image, 0, 0, totalWidth, totalHeight);

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('No se pudo generar la imagen.');
    await deliver(blob, options.fileName, options.title);
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}
