import { loadStripe } from '@stripe/stripe-js/pure';

function setupCheckout() {
  const startForm = document.querySelector<HTMLFormElement>('#checkout-start');
  const startButton = startForm?.querySelector<HTMLButtonElement>('button');
  const attempt = startForm?.querySelector<HTMLInputElement>('[name="attempt"]');
  const publishableKey = startForm?.dataset.publishableKey;
  const paymentForm = document.querySelector<HTMLFormElement>('#checkout-payment');
  const payButton = paymentForm?.querySelector<HTMLButtonElement>('button');
  const email = document.querySelector<HTMLInputElement>('#checkout-email');
  const paymentContainer = document.getElementById('payment-element');
  const amount = document.getElementById('payment-amount');
  const notice = document.getElementById('checkout-notice');
  const dialog = document.querySelector<HTMLDialogElement>('#payment-error');
  const dialogMessage = document.getElementById('payment-error-description');

  if (
    !startForm || !startButton || !attempt || !publishableKey ||
    !paymentForm || !payButton || !email || !paymentContainer || !amount || !notice || !dialog || !dialogMessage
  ) return;

  const openCheckout = async (event: SubmitEvent) => {
    event.preventDefault();
    if (startButton.disabled) return;
    startButton.disabled = true;
    notice.hidden = false;
    notice.textContent = 'Cargando el formulario de Stripe…';

    const showHostedFallback = () => {
      paymentForm.hidden = true;
      startForm.hidden = false;
      startForm.removeEventListener('submit', openCheckout);
      startButton.disabled = false;
      startButton.textContent = 'Abrir la página de Stripe';
      notice.textContent = 'El formulario integrado no está disponible. Puedes continuar en Stripe.';
      notice.hidden = false;
    };

    try {
      const stripe = await loadStripe(publishableKey, { locale: 'es' });
      if (!stripe) throw new Error('Stripe.js is unavailable');
      const response = await fetch(startForm.action, {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: new URLSearchParams({ attempt: attempt.value }),
      });
      if (!response.ok) throw new Error('Checkout Session is unavailable');
      const { clientSecret } = await response.json();
      if (typeof clientSecret !== 'string') throw new Error('Invalid checkout response');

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
      const element = checkout.createPaymentElement({ layout: 'tabs' });

      element.on('ready', () => {
        notice.hidden = true;
        payButton.disabled = false;
        email.focus();
      });
      element.on('loaderror', showHostedFallback);
      dialog.addEventListener('close', () => element.focus());

      paymentForm.addEventListener('submit', async (submitEvent) => {
        submitEvent.preventDefault();
        if (payButton.disabled) return;
        payButton.disabled = true;
        payButton.textContent = 'Confirmando…';

        try {
          const confirmation = await actions.confirm({ email: email.value, redirect: 'if_required' });
          if (confirmation.type === 'error') {
            dialogMessage.textContent = confirmation.error.message || 'Verifica la tarjeta o usa otra tarjeta de prueba.';
            payButton.textContent = 'Pagar';
            payButton.disabled = false;
            dialog.showModal();
            return;
          }
        } catch {
          // The result may be unknown after a network error, so check it before offering a new attempt.
        }
        window.location.assign(statusUrl);
      });

      startForm.hidden = true;
      paymentForm.hidden = false;
      element.mount(paymentContainer);
    } catch {
      showHostedFallback();
    }
  };

  startForm.addEventListener('submit', openCheckout);
}

setupCheckout();
