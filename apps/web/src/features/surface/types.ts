import type { BlockOf, BlockType, ReminderDraft, SurfaceAction } from '@cartera/contracts';

export type OnAction = (action: SurfaceAction) => void;

/**
 * Cómo entra una respuesta en pantalla.
 * - `fade`: toda la respuesta aparece junta.
 * - `cascade`: los bloques entran uno tras otro.
 * - `draw`: en cascada, y además las gráficas se dibujan. Es la entrada por defecto: toda
 *   cifra en pantalla es verdadera en cada cuadro.
 * - `build`: como `draw`, y además las cifras cuentan y las filas entran una por una.
 */
export type Entrance = 'fade' | 'cascade' | 'draw' | 'build';

export type ChartBlock = BlockOf<'bar_chart'> | BlockOf<'line_chart'> | BlockOf<'aging_chart'>;

export type SaveResult = 'saved' | 'removed' | 'full';

/**
 * Lo que una gráfica puede pedirle a la página. La superficie no sabe dónde se guardan las
 * gráficas: quien la monta decide (igual que con `onAction`).
 */
export interface ChartTools {
  /** Día de los datos, para el pie de la imagen descargada. */
  readonly asOf: string | null;
  isSaved(block: ChartBlock): boolean;
  /** `origin` es la tarjeta de la gráfica, por si quien guarda quiere animar la captura. */
  toggleSaved?(block: ChartBlock, origin: HTMLElement): SaveResult;
  remove?(block: ChartBlock): void;
}

export interface BlockProps<Type extends BlockType> {
  readonly block: BlockOf<Type>;
  readonly onAction: OnAction;
  /** Recordatorios ya enviados en esta sesión, por `reminderKey`. */
  readonly sentReminders: ReadonlySet<string>;
  readonly disabled: boolean;
  readonly entrance: Entrance;
  readonly charts?: ChartTools | undefined;
}

/** Identidad de un recordatorio: mismo cliente, mismas facturas y misma plantilla. */
export function reminderKey(
  draft: Pick<ReminderDraft, 'customer_id' | 'invoice_ids' | 'template_id'>,
): string {
  return `${draft.customer_id}:${[...draft.invoice_ids].sort((a, b) => a - b).join(',')}:${draft.template_id}`;
}
