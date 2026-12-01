import { randomBytes, randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { database } from './database';

const productTable = 'luminous_store.product';
const attemptTable = 'luminous_store.attempts';

export type Source = 'instagram' | 'tiktok' | 'enlace' | 'web';
export type Shipping = {
  name: string;
  street: string;
  neighborhood: string;
  postal: string;
  city: string;
  state: string;
};

export type Attempt = {
  id: string;
  reference: string;
  source: Source;
  step: 'envio' | 'pago' | 'confirmado';
  status: 'open' | 'held' | 'paid' | 'expired';
  created_at: Date;
  updated_at: Date;
  email: string | null;
  phone: string | null;
  shipping: Shipping | null;
  last_error: string | null;
  support_note: string | null;
  price_cents: number | null;
  shipping_cents: number | null;
  reserved_at: Date | null;
  stripe_session_id: string | null;
  paid_at: Date | null;
  shipped_at: Date | null;
};

export type ProductSettings = {
  price_cents: number;
  shipping_cents: number;
  stock: number;
  revision: number;
};

export const money = (cents: number) => new Intl.NumberFormat('es-MX', {
  style: 'currency', currency: 'MXN',
}).format(cents / 100) + ' MXN';

export function sourceFrom(value: string | null): Source {
  return value === 'instagram' || value === 'tiktok' || value === 'enlace' ? value : 'web';
}

async function withInventory<T>(operation: (client: PoolClient, product: ProductSettings) => Promise<T>) {
  const client = await database().connect();
  try {
    await client.query('begin');
    const { rows: [product] } = await client.query<ProductSettings>(
      `select * from ${productTable} where id = 1 for update`,
    );
    if (!product) throw new Error('Store schema has not been initialized');
    const result = await operation(client, product);
    await client.query('commit');
    return result;
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
}

async function reserved(client: PoolClient) {
  const { rows: [result] } = await client.query<{ total: number }>(
    `select count(*)::int as total from ${attemptTable} where status = 'held'`,
  );
  return result.total;
}

export async function getProduct() {
  const { rows: [record] } = await database().query<ProductSettings & { available: number }>(`
    select p.*, p.stock - (select count(*)::int from ${attemptTable} where status = 'held') as available
    from ${productTable} p where p.id = 1`);
  if (!record) throw new Error('Store schema has not been initialized');
  return record;
}

export async function updateProduct(values: ProductSettings) {
  return withInventory(async (client, product) => {
    if (values.revision !== product.revision || values.stock < await reserved(client)) return false;
    await client.query(`
      update ${productTable} set price_cents = $1, shipping_cents = $2, stock = $3, revision = revision + 1 where id = 1
    `, [values.price_cents, values.shipping_cents, values.stock]);
    return true;
  });
}

export const attemptCookie = 'luminous-attempt';
export const isAttemptId = (value: string | undefined): value is string =>
  Boolean(value && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value));

export async function findAttempt(id: string) {
  const { rows: [attempt] } = await database().query<Attempt>(
    `select * from ${attemptTable} where id = $1`, [id],
  );
  return attempt;
}

export async function openAttempt(id: string | undefined, source: Source) {
  const current = isAttemptId(id) ? await findAttempt(id) : undefined;
  if (current?.status === 'held' || (current?.status === 'open' && current.source === source)) return current;

  const { rows: [attempt] } = await database().query<Attempt>(`
    insert into ${attemptTable} (id, reference, source) values ($1, $2, $3) returning *
  `, [randomUUID(), 'LU-' + randomBytes(8).toString('hex').toUpperCase(), source]);
  return attempt;
}

export async function recordIssue(id: string, issue: string) {
  await database().query(`
    update ${attemptTable} set last_error = $2, updated_at = now() where id = $1 and status in ('open', 'held')
  `, [id, issue]);
}

type ReserveResult =
  | { state: 'ready'; attempt: Attempt }
  | { state: 'closed' | 'no-stock' | 'quote-changed' };

export async function reserveAttempt(
  id: string,
  shipping: Shipping,
  email: string,
  phone: string,
  quote: Pick<ProductSettings, 'price_cents' | 'shipping_cents'>,
): Promise<ReserveResult> {
  return withInventory(async (client, product) => {
    const { rows: [current] } = await client.query<Attempt>(
      `select * from ${attemptTable} where id = $1 for update`, [id],
    );
    if (!current || current.status === 'paid' || current.status === 'expired') return { state: 'closed' };
    if (current.status === 'held') return { state: 'ready', attempt: current };

    const quoteChanged = quote.price_cents !== product.price_cents || quote.shipping_cents !== product.shipping_cents;
    const noStock = product.stock <= await reserved(client);
    if (quoteChanged || noStock) {
      const state = quoteChanged ? 'quote-changed' : 'no-stock';
      await client.query(`
        update ${attemptTable} set email = $2, phone = $3, shipping = $4, last_error = $5, updated_at = now() where id = $1
      `, [id, email, phone, shipping, state]);
      return { state };
    }

    const { rows: [attempt] } = await client.query<Attempt>(`
      update ${attemptTable}
      set email = $2, phone = $3, shipping = $4, price_cents = $5, shipping_cents = $6,
          status = 'held', step = 'pago', reserved_at = now(), updated_at = now(), last_error = null
      where id = $1 returning *
    `, [id, email, phone, shipping, product.price_cents, product.shipping_cents]);
    return { state: 'ready', attempt };
  });
}

export async function bindSession(id: string, sessionId: string) {
  const { rowCount } = await database().query(`
    update ${attemptTable} set stripe_session_id = $2, updated_at = now()
    where id = $1 and status in ('held', 'paid') and (stripe_session_id is null or stripe_session_id = $2)
  `, [id, sessionId]);
  if (rowCount !== 1) throw new Error('Checkout Session does not match the reservation');
}

export async function closeUncreatedCheckout(id: string) {
  await withInventory(async (client) => {
    await client.query(`
      update ${attemptTable} set status = 'expired', last_error = 'checkout-unavailable', updated_at = now()
      where id = $1 and status = 'held' and stripe_session_id is null
    `, [id]);
  });
}

export type ReconciledPayment = {
  attemptId: string;
  sessionId: string;
  amount: number;
  status: 'paid' | 'expired';
};

export async function reconcilePayment(payment: ReconciledPayment) {
  return withInventory(async (client) => {
    const { rows: [attempt] } = await client.query<Attempt>(
      `select * from ${attemptTable} where id = $1 for update`, [payment.attemptId],
    );

    if (
      !attempt || attempt.price_cents === null || attempt.shipping_cents === null ||
      attempt.price_cents + attempt.shipping_cents !== payment.amount ||
      (attempt.stripe_session_id && attempt.stripe_session_id !== payment.sessionId)
    ) return false;
    if (attempt.status !== 'held') return true;

    if (payment.status === 'paid') {
      await client.query(`update ${productTable} set stock = stock - 1, revision = revision + 1 where id = 1`);
      await client.query(`
        update ${attemptTable} set status = 'paid', step = 'confirmado', stripe_session_id = $2,
          paid_at = now(), updated_at = now(), last_error = null where id = $1
      `, [payment.attemptId, payment.sessionId]);
    } else {
      await client.query(`
        update ${attemptTable} set status = 'expired', stripe_session_id = $2, updated_at = now()
        where id = $1
      `, [payment.attemptId, payment.sessionId]);
    }
    return true;
  });
}

export async function listAttempts(reference: string, onlyPaid: boolean, page: number) {
  const { rows } = await database().query<Attempt>(`
    select * from ${attemptTable}
    where ($1 = '' or reference = $1) and (not $2 or status = 'paid')
    order by updated_at desc, id desc limit 31 offset $3
  `, [reference, onlyPaid, (page - 1) * 30]);
  return rows;
}

export async function getMetrics() {
  const { rows: [totals] } = await database().query<{ attempts: number; paid: number; to_ship: number }>(`
    select count(*)::int as attempts, count(*) filter (where status = 'paid')::int as paid,
      count(*) filter (where status = 'paid' and shipped_at is null)::int as to_ship
    from ${attemptTable}
  `);
  return totals;
}

export async function updateSupport(id: string, note: string) {
  const { rowCount } = await database().query(`
    update ${attemptTable} set support_note = $2, updated_at = now() where id = $1
  `, [id, note]);
  return rowCount === 1;
}

export async function markShipped(id: string) {
  const { rowCount } = await database().query(`
    update ${attemptTable} set shipped_at = coalesce(shipped_at, now()), updated_at = now()
    where id = $1 and status = 'paid'
  `, [id]);
  return rowCount === 1;
}
