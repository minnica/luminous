# Luminous

Demo de la landing de Truffles y su pedido de ejemplo. El pago usa Stripe Checkout en modo de pruebas y un importe de muestra en pesos mexicanos.

## Iniciar la demo

Con Node.js 22.23.4 o superior y npm 9.6.5 o superior:

```sh
npm ci
npm run dev
```

Abre [la landing local](http://localhost:4321/) y elige **Comprar sérum**. Para verificar el proyecto y compilar para Vercel:

```sh
npm run check
npm run build
```

## Probar pagos

Crea `.env.local` a partir de [`.env.example`](.env.example). Asigna a `STRIPE_SECRET_KEY` la clave secreta de un sandbox y a `STRIPE_PUBLISHABLE_KEY` la clave publicable `pk_test_` del mismo sandbox para el formulario integrado. El servidor acepta únicamente claves de prueba. En Vercel, guarda la clave secreta como variable de tipo Secret y configura `STRIPE_CHECKOUT_ORIGIN` con el origen HTTPS de la demo, sin ruta. En local se admite el origen del servidor en loopback.

Si usas un sandbox temporal, puedes indicar su vencimiento en `STRIPE_TEST_AVAILABLE_UNTIL` con una fecha y hora ISO 8601. A partir de esa fecha la pasarela muestra la opción de volver al resumen.

1. Abre el resumen de pedido y selecciona **Continuar al pago de prueba**. Revisa el importe y continúa a Stripe.
2. Para probar la confirmación, usa `4242 4242 4242 4242`, una fecha futura, un CVC de tres dígitos y datos ficticios. El pago confirmado abre la pantalla de éxito.
3. Prueba el rechazo con `4000 0000 0000 0002`. En el modal, elige **Cambiar datos de pago** para regresar al formulario. Edita la tarjeta y vuelve a elegir **Pagar** para enviar un nuevo intento. [Tarjetas de prueba de Stripe](https://docs.stripe.com/testing)

Astro genera las páginas de la campaña como estáticas. El adaptador de Vercel ejecuta las rutas de pago y confirmación bajo demanda. La confirmación consulta la sesión de Stripe en el servidor. El flujo de demostración no genera pedidos para surtir.

## Cambiar contenido

- Edita `samplePriceInCents` y los textos en `src/content/landing.ts`. Cambia `order.path` para actualizar el destino de los tres enlaces de compra.
- Sustituye `src/assets/serum-portada.jpg` y `src/assets/serum-detalle.jpg` cuando estén disponibles las fotos aprobadas. Mantén el frasco centrado y completo para el recorte de portada y actualiza los textos alternativos. Astro vuelve a generar los tamaños y formatos al compilar.

## Material provisional

La portada y el acercamiento se crearon con ImageGen integrado. Ambas imágenes muestran la misma propuesta de envase. El ícono `public/luminous.png` deriva de la portada. El modo de uso es ilustrativo y el precio de $590 MXN es una muestra.

<details>
<summary>Instrucciones de generación de las fotos</summary>

**Portada**

Create ONE square premium editorial product photograph for the main visual of the Luminous Truffles serum website, realistic physical studio photography, no website UI. Single closed cosmetic airless pump bottle, upright, turned almost face-on, positioned horizontally at 51% and vertically centered in the frame. The bottle is a slim rounded cylinder of matte frosted powder-blue ceramic-coated glass, shoulder slightly rounded, glass/body height around 70% of combined bottle height. It has a polished champagne-gold smooth cylindrical closed cap (30% of full height), with a fine shoulder ring in matching champagne gold and calm, refined reflections. Slim body, entire bottle width about 32% of its total height. On the blue body print tasteful precise dark navy typography, “LUMINOUS” in clean editorial serif uppercase, centered and moderately sized, with tiny “TRUFFLES” below. The bottle including cap and base must be completely visible and occupy only about 63% of the square height, centered vertically with generous empty top and bottom crop room because a mobile landscape crop must show the entire bottle. Its cobalt-toned rim light makes the muted blue body separate clearly from the deep midnight navy studio backdrop. Scene details: a warm diagonal shaft of soft grazing light from upper right drifting across the ink-blue backdrop, high-end perfume campaign chiaroscuro with clean readable label and warm metallic glints; bottle stands on a soft matte ink navy stone tabletop with subtle texture and a diagonal long-edged shadow cast towards lower left. Background is an uninterrupted dark blue studio cyclorama with slightly lighter blue-gray gradients and broad architectural soft shadows, some dusk texture, lower right has a restrained pool of muted warm light. Restrained tactile luxury, elevated still life, realistic material highlights and textured backdrop, sharp bottle and label. No exterior scene, no flowers, no carton, no other items, no stylized lettering outside the bottle, no frame, no watermark. This is a provisional conceptual packaging photograph, the finished photograph is edge-to-edge.

**Detalle**

Create ONE new editorial product macro photograph for a website detail panel, using the previous finished Luminous Truffles image strictly as the packaging identity reference. Keep that exact same frosted powder-blue cylindrical bottle, slim ratio, matching smooth polished champagne-gold closed cap and gold shoulder ring, and the exact dark navy centered LUMINOUS / TRUFFLES printing, same size and layout. Change the camera and backdrop for a complementary shot. Take an extreme tactile macro of the bottle on a warm ivory limestone studio surface, the bottle pointing diagonally from the lower left toward the upper right, with its large cap catching the warm grazing window light on the upper right. We clearly see the front label and fine frosted-glass texture in focus, and only a little of the base can be cut by the left or bottom edge. Delicate shadow and slightly harder gleam across its gold cap, editorial shallow depth of field with visible mineral grain, muted cream and pale honey tones contrasted by the cool blue bottle. Cream stone occupies the top left and lower right with natural soft shadow gradients, packaging diagonally spans most of the canvas. Photoreal high-end beauty still life. Square edge-to-edge image, no text outside the bottle, no second bottle, no hand, no flowers, no box, no decorative props, no watermark.

</details>
