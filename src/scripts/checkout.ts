import type { StripePaymentElement } from '@stripe/stripe-js';
import { loadStripe } from '@stripe/stripe-js/pure';

type CheckoutReply = { clientSecret?: string; statusUrl?: string; reference?: string; resume?: boolean; error?: string };

const errors: Record<string, string> = {
  'invalid-address': 'Revisa el correo, el teléfono y los datos de envío.',
  'no-stock': 'El sérum está agotado en este momento.',
  'quote-changed': 'El importe cambió. Recarga la página para revisar el nuevo precio.',
  'closed': 'El intento terminó. Recarga la página para iniciar otro.',
  'unavailable': 'El pago de prueba no está disponible. Puedes volver a intentarlo.',
};

function setupCheckout() {
  const shippingForm = document.querySelector<HTMLFormElement>('#checkout-shipping');
  const startForm = shippingForm ?? document.querySelector<HTMLFormElement>('#checkout-start');
  const startButton = startForm?.querySelector<HTMLButtonElement>('button');
  const publishableKey = startForm?.dataset.publishableKey;
  const paymentForm = document.querySelector<HTMLFormElement>('#checkout-payment');
  const payButton = paymentForm?.querySelector<HTMLButtonElement>('button');
  const email = document.querySelector<HTMLInputElement>('#checkout-email');
  const paymentContainer = document.getElementById('payment-element');
  const amount = document.getElementById('payment-amount');
  const notice = document.getElementById('checkout-notice');
  const reference = document.querySelector<HTMLParagraphElement>('#checkout-reference');
  const referenceValue = reference?.querySelector('strong');
  const dialog = document.querySelector<HTMLDialogElement>('#payment-error');
  const dialogMessage = document.getElementById('payment-error-description');

  if (
    !startForm || !startButton || !publishableKey || !paymentForm ||
    !payButton || !paymentContainer || !amount || !notice || !dialog || !dialogMessage
  ) return;

  const showNotice = (message: string) => {
    notice.textContent = message;
    notice.hidden = false;
  };

  const post = async (body: URLSearchParams): Promise<CheckoutReply> => {
    const response = await fetch(startForm.action, {
      method: 'POST', headers: { Accept: 'application/json' }, body,
    });
    return response.json();
  };

  const report = (action: string) => {
    if (shippingForm) void post(new URLSearchParams({ action })).catch(() => {});
  };

  let element: StripePaymentElement | undefined;
  let confirmPayment: (() => Promise<void>) | undefined;
  let submitting = false;
  let resume = false;

  const showLoadError = () => {
    paymentForm.hidden = true;
    startForm.hidden = false;
    startButton.disabled = false;
    if (shippingForm) {
      showNotice(errors.unavailable);
      return;
    }
    startForm.removeEventListener('submit', openCheckout);
    startButton.textContent = 'Abrir la página de Stripe';
    showNotice('El formulario integrado no está disponible. Puedes continuar en Stripe.');
  };

  const openPayment = async (clientSecret: string) => {
    const stripe = await loadStripe(publishableKey, { locale: 'es' });
    if (!stripe) throw new Error('Stripe.js is unavailable');
    const checkout = stripe.initCheckoutElementsSdk({
      clientSecret,
      defaultValues: { billingAddress: { address: { country: 'MX' } } },
      elementsOptions: {
        appearance: {
          variables: {
            colorPrimary: '#202B40',
            colorText: '#171F30',
            colorBackground: '#FAF6EE',
            colorDanger: '#9c352b',
            borderRadius: '0px',
          },
        },
      },
    });
    const result = await checkout.loadActions();
    if (result.type === 'error') throw new Error('Checkout could not be loaded');

    const { actions } = result;
    const session = actions.getSession();
    const statusUrl = `/exito/?${new URLSearchParams({ session_id: session.id })}`;
    amount.textContent = session.total.total.amount;

    element?.destroy();
    element = checkout.createPaymentElement({ layout: 'tabs' });
    element.on('ready', () => {
      notice.hidden = true;
      payButton.disabled = false;
      if (shippingForm) element?.focus();
      else email?.focus();
    });
    element.on('loaderror', showLoadError);
    confirmPayment = async () => {
      try {
        const confirmation = await actions.confirm({
          ...(!shippingForm && { email: email?.value }),
          redirect: 'if_required',
        });
        if (confirmation.type === 'error') {
          report('payment-error');
          dialogMessage.textContent = confirmation.error.message || 'Verifica la tarjeta o usa otra tarjeta de prueba.';
          payButton.textContent = 'Pagar';
          payButton.disabled = false;
          dialog.showModal();
          return;
        }
      } catch {
        // Check the result after an interrupted request before offering another payment.
      }
      window.location.assign(statusUrl);
    };
    startForm.hidden = true;
    paymentForm.hidden = false;
    payButton.disabled = true;
    element.mount(paymentContainer);
  };

  const requestPayment = async () => {
    if (submitting) return;
    submitting = true;
    startButton.disabled = true;
    showNotice('Cargando el formulario de Stripe…');
    try {
      const body = new URLSearchParams();
      if (shippingForm) body.set('action', resume ? 'resume' : 'address');
      if (!resume) {
        for (const [key, value] of new FormData(startForm)) {
          if (typeof value === 'string') body.set(key, value);
        }
      }
      const { clientSecret, statusUrl, error } = await post(body);
      if (statusUrl?.startsWith('/exito/?session_id=cs_test_')) {
        window.location.assign(statusUrl);
        return;
      }
      if (!clientSecret) {
        if (!shippingForm) {
          showLoadError();
          return;
        }
        showNotice(errors[error ?? ''] ?? errors.unavailable);
        startButton.disabled = false;
        return;
      }
      resume = Boolean(shippingForm);
      await openPayment(clientSecret);
    } catch {
      showLoadError();
    } finally {
      submitting = false;
    }
  };

  function openCheckout(event: SubmitEvent) {
    event.preventDefault();
    if (!startButton?.disabled) void requestPayment();
  }

  paymentForm.addEventListener('submit', (event) => {
    event.preventDefault();
    if (payButton.disabled || !confirmPayment) return;
    payButton.disabled = true;
    payButton.textContent = 'Confirmando…';
    void confirmPayment();
  });
  dialog.addEventListener('close', () => element?.focus());
  startForm.addEventListener('submit', openCheckout);

  if (shippingForm) {
    const initialize = async () => {
      try {
        const result = await post(new URLSearchParams({ action: 'start', source: shippingForm.dataset.source ?? '' }));
        if (!result.reference) throw new Error('Checkout reference missing');
        if (reference && referenceValue) {
          referenceValue.textContent = result.reference;
          reference.hidden = false;
        }
        let reported = false;
        shippingForm.addEventListener('invalid', () => {
          if (!reported) report('address-error');
          reported = true;
        }, true);
        startButton.disabled = false;
        if (result.resume) {
          resume = true;
          await requestPayment();
        }
      } catch {
        showNotice(errors.unavailable);
      }
    };
    void initialize();
  }
}

setupCheckout();
