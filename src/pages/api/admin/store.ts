import type { APIRoute } from 'astro';
import { adminOriginMatches, getAdmin, privateHeaders } from '../../../server/admin';
import { isAttemptId, markShipped, updateProduct, updateSupport } from '../../../server/store';

export const prerender = false;

function numberField(value: FormDataEntryValue | null, price = false) {
  if (typeof value !== 'string') return NaN;
  if (price) {
    if (!/^\d{1,5}(?:\.\d{1,2})?$/.test(value)) return NaN;
    return Math.round(Number(value) * 100);
  }
  return /^\d{1,9}$/.test(value) ? Number(value) : NaN;
}

export const POST: APIRoute = async ({ request, url }) => {
  if (!adminOriginMatches(url) || request.headers.get('origin') !== url.origin ||
      request.headers.get('content-type')?.split(';', 1)[0] !== 'application/x-www-form-urlencoded') {
    return new Response(null, { status: 403, headers: privateHeaders });
  }
  if (!await getAdmin(request.headers)) return new Response(null, { status: 401, headers: privateHeaders });

  const form = await request.formData();
  const action = form.get('action');
  const pane = action === 'product' ? 'producto' : 'intentos';
  let result = 'invalid';
  try {
    if (action === 'product') {
      const price_cents = numberField(form.get('price'), true);
      const shipping_cents = numberField(form.get('shipping'), true);
      const stock = numberField(form.get('stock'));
      const revision = numberField(form.get('revision'));
      if ([price_cents, shipping_cents, stock, revision].every(Number.isSafeInteger) &&
          price_cents >= 1000 && stock <= 999999) {
        result = await updateProduct({ price_cents, shipping_cents, stock, revision }) ? 'saved' : 'conflict';
      }
    } else {
      const id = form.get('id');
      const note = form.get('note');
      if (typeof id === 'string' && isAttemptId(id)) {
        if (action === 'ship') result = await markShipped(id) ? 'saved' : 'conflict';
        if (action === 'support' && typeof note === 'string' && note.length <= 1000) {
          result = await updateSupport(id, note.trim()) ? 'saved' : 'conflict';
        }
      }
    }
  } catch {
    console.error('Administrative store update failed');
    result = 'unavailable';
  }
  const reference = form.get('reference');
  const query = new URLSearchParams({ estado: result });
  if (typeof reference === 'string' && /^LU-[A-F0-9]{16}$/.test(reference)) query.set('folio', reference);
  return new Response(null, { status: 303, headers: { ...privateHeaders, Location: `/admin/?${query}#${pane}` } });
};
