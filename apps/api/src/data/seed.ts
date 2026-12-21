import { Decimal } from 'decimal.js';
import type { Customer, Invoice, Payment } from '@cartera/contracts';
import { addDays } from '../domain/dates.js';
import type { PortfolioDataset } from '../domain/portfolio.js';

/**
 * Generador determinista de una cartera ficticia. Misma semilla y mismo "hoy" producen
 * exactamente los mismos datos en cualquier instancia, así las lecturas son coherentes sin
 * base de datos. Las fechas son relativas a "hoy" para que la cartera nunca se vea vieja.
 */

const DEFAULT_SEED = 20261221;
const MONTHS_OF_HISTORY = 9;

/** PRNG pequeño y reproducible (mulberry32). */
function createRandom(seed: number) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min: number, max: number) => min + Math.floor(next() * (max - min + 1)),
    pick: <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)] as T,
    chance: (probability: number) => next() < probability,
  };
}

const KINDS = [
  'Grupo',
  'Comercializadora',
  'Distribuidora',
  'Constructora',
  'Transportes',
  'Industrias',
  'Servicios',
  'Inmobiliaria',
] as const;

// Nombres inventados para la demo; cualquier parecido con una empresa real es coincidencia.
const NAMES = [
  'Altamira Norte',
  'Sierra Clara',
  'Río Ancho',
  'Monte Azul',
  'Los Encinos',
  'Tres Cumbres',
  'Valle Sereno',
  'Punta Brava',
  'Cielo Abierto',
  'Piedra Blanca',
  'Arco del Sol',
  'Laguna Verde del Bajío',
  'Roble Viejo',
  'Camino Real del Desierto',
  'Nogal Alto',
  'Puerto Calma',
  'Cantera Rosa',
  'Loma Larga del Norte',
  'Agua Clara',
  'Mesa del Viento',
] as const;

type Profile = 'on_time' | 'slow' | 'delinquent';

function profileFor(random: ReturnType<typeof createRandom>): Profile {
  const roll = random.next();
  if (roll < 0.5) return 'on_time';
  if (roll < 0.8) return 'slow';
  return 'delinquent';
}

/** RFC con formato de persona moral y fecha imposible de confundir con uno real de la demo. */
function fakeTaxId(name: string, index: number): string {
  const letters = name
    .normalize('NFD')
    .replace(/[^A-Za-z]/g, '')
    .toUpperCase()
    .padEnd(3, 'X')
    .slice(0, 3);
  const serial = String(index).padStart(2, '0');
  return `${letters}0001${serial}XX${index % 10}`;
}

function buildCustomers(
  random: ReturnType<typeof createRandom>,
): Array<Customer & { profile: Profile }> {
  const customers: Array<Customer & { profile: Profile }> = [];
  let id = 1;
  for (const kind of KINDS) {
    for (let i = 0; i < 5; i += 1) {
      const name = NAMES[(id * 7 + i * 3) % NAMES.length] as string;
      const displayName = `${kind} ${name}`;
      if (customers.some((customer) => customer.display_name === displayName)) continue;
      customers.push({
        customer_id: id,
        display_name: displayName,
        legal_name: `${displayName}, S.A. de C.V.`,
        tax_id: fakeTaxId(name, id),
        credit_days: random.pick([15, 30, 30, 45, 60]),
        profile: profileFor(random),
      });
      id += 1;
    }
  }
  return customers;
}

function amount(random: ReturnType<typeof createRandom>, base: number): number {
  // Ticket alrededor de la base del cliente, en pesos con centavos.
  const factor = 0.4 + random.next() * 1.6;
  return new Decimal(base).times(factor).toDecimalPlaces(2).toNumber();
}

/** Días entre el vencimiento y el pago según el perfil; `null` si el cliente no paga. */
function paymentDelay(random: ReturnType<typeof createRandom>, profile: Profile): number | null {
  switch (profile) {
    case 'on_time':
      return random.int(-6, 4);
    case 'slow':
      return random.int(6, 45);
    case 'delinquent':
      return random.chance(0.55) ? random.int(20, 95) : null;
  }
}

export function generateDataset(today: string, seed: number = DEFAULT_SEED): PortfolioDataset {
  const random = createRandom(seed);
  const customers = buildCustomers(random);
  const invoices: Invoice[] = [];
  const payments: Payment[] = [];
  let invoiceId = 1000;
  let paymentId = 5000;

  for (const customer of customers) {
    const baseTicket = random.pick([8_500, 18_000, 32_000, 54_000, 96_000, 180_000]);
    const perMonth = random.int(1, 3);

    for (let month = MONTHS_OF_HISTORY - 1; month >= 0; month -= 1) {
      for (let k = 0; k < perMonth; k += 1) {
        const invoiceDate = addDays(today, -(month * 30 + random.int(0, 29)));
        const dateDue = addDays(invoiceDate, customer.credit_days);
        const total = amount(random, baseTicket);
        const delay = paymentDelay(random, customer.profile);
        const paymentDate = delay === null ? null : addDays(dateDue, delay);
        const settled = paymentDate !== null && paymentDate <= today && paymentDate >= invoiceDate;

        let paid = 0;
        invoiceId += 1;

        if (settled) {
          paid = total;
          payments.push({
            payment_id: (paymentId += 1),
            invoice_id: invoiceId,
            payment_date: paymentDate,
            amount: total,
          });
        } else if (random.chance(0.14)) {
          // Abono parcial en facturas que siguen abiertas.
          const partialDate = addDays(invoiceDate, random.int(8, 24));
          if (partialDate <= today) {
            paid = new Decimal(total)
              .times(0.3 + random.next() * 0.3)
              .toDecimalPlaces(2)
              .toNumber();
            payments.push({
              payment_id: (paymentId += 1),
              invoice_id: invoiceId,
              payment_date: partialDate,
              amount: paid,
            });
          }
        }

        invoices.push({
          invoice_id: invoiceId,
          customer_id: customer.customer_id,
          series: 'A',
          invoice_num: String(invoiceId),
          invoice_date: invoiceDate,
          date_due: dateDue,
          settled_date: settled ? paymentDate : null,
          amount_total: total,
          amount_paid: paid,
          amount_remaining: new Decimal(total).minus(paid).toDecimalPlaces(2).toNumber(),
          payment_method: customer.credit_days <= 15 ? 'PUE' : 'PPD',
          status: 'valid',
        });
      }
    }
  }

  return {
    customers: customers.map(({ profile: _profile, ...customer }) => customer),
    invoices,
    payments,
  };
}
