const samplePrice = 590;
const category = 'Sérum';
const variant = 'Truffles';
const priceLabel = `${new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
  minimumFractionDigits: Number.isInteger(samplePrice) ? 0 : 2,
  maximumFractionDigits: 2,
}).format(samplePrice)} MXN`;

export const landing = {
  brand: 'Luminous',
  pageTitle: 'Luminous · Sérum Truffles',
  pageDescription: 'Conoce Truffles, el sérum facial disponible exclusivamente en la web de Luminous.',
  skipLabel: 'Saltar al contenido',
  navigation: {
    label: 'Navegación principal',
    product: 'El sérum',
    help: 'Ayuda',
  },
  product: {
    name: `${category} ${variant}`,
    category,
    variant,
    exclusivity: 'Exclusivo en línea',
    tagline: 'Un momento para tu piel.',
    priceLabel,
    priceNote: 'Precio de muestra',
    buyLabel: 'Comprar sérum',
    quickBuyLabel: 'Compra rápida',
    exploreLabel: 'Conocer el sérum',
    imageAlt: 'Envase conceptual de Truffles en azul esmerilado con tapa dorada, bajo una luz rasante.',
  },
  detail: {
    eyebrow: 'El sérum',
    title: 'Truffles, de cerca.',
    description: 'Un sérum facial para integrar a tu rutina de cuidado. El envase conceptual reúne el azul esmerilado y el brillo del dorado champaña.',
    caption: 'Envase conceptual para esta demostración.',
    imageAlt: 'Acercamiento a la tapa dorada y al acabado azul esmerilado del envase conceptual de Truffles.',
  },
  ritual: {
    eyebrow: 'Modo de uso',
    title: 'Tu momento Truffles.',
    note: 'Guía ilustrativa. Para la aplicación, sigue las indicaciones del envase definitivo.',
    steps: [
      { title: 'Prepara', description: 'Empieza con el rostro limpio y seco.' },
      { title: 'Aplica', description: 'Extiende una capa fina según las indicaciones del envase.' },
      { title: 'Deja asentar', description: 'Deja que el sérum se asiente antes de continuar con tu rutina.' },
    ],
  },
  help: {
    eyebrow: 'Ayuda',
    title: 'Antes de comprar.',
    description: 'Consulta dónde se venderá Truffles y qué encontrarás en el pedido de demostración.',
    linkLabel: 'Consultar preguntas',
    faqs: [
      {
        question: '¿Dónde podré comprar Truffles?',
        answer: 'El sérum se venderá exclusivamente en la web de Luminous, cuando haya existencias en México.',
      },
      {
        question: '¿El precio y el envío ya están definidos?',
        answer: 'El precio que ves es de muestra. El precio final, el costo de envío y los plazos se confirmarán antes del lanzamiento.',
      },
      {
        question: '¿Qué pasa al tocar «Comprar sérum»?',
        answer: 'Se abre un resumen de pedido de ejemplo con una unidad de Truffles. Puedes revisar el precio de muestra y regresar a esta página. La demostración no solicita datos personales ni realiza cobros.',
      },
    ],
  },
  closing: {
    eyebrow: 'Exclusivo en línea',
    title: 'Haz espacio para Truffles.',
  },
  order: {
    path: '/pedido/',
    returnPath: '/',
    title: 'Resumen de pedido',
    eyebrow: 'Demostración',
    description: 'Revisa el producto y el subtotal de este pedido de ejemplo.',
    quantityLabel: 'Cantidad',
    shippingLabel: 'Envío',
    shippingValue: 'Por confirmar',
    totalLabel: 'Subtotal de muestra',
    note: 'Este pedido es de demostración. Aquí no se solicitan datos personales ni se realiza ningún cargo.',
    returnLabel: 'Volver a Luminous',
  },
};
