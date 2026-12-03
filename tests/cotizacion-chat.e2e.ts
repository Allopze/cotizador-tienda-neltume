import { test, expect } from './fixtures-e2e';
import { crearBorrador, leer } from './api-e2e';
import { iniciarSesion } from './login-e2e';

test('«emítela» en el chat abre el diálogo de emisión de la pantalla y emite la cotización', async ({ page }) => {
  await iniciarSesion(page);
  const borrador = await crearBorrador(page.request, { cliente: 'Emitir por chat E2E' });
  await page.goto(`/?cotizacion=${encodeURIComponent(borrador.id)}`);
  const verConversacion = page.getByRole('button', { name: 'Ver conversación →' });
  if (await verConversacion.isVisible()) await verConversacion.click();
  await page.getByLabel('Escribe tu pedido').fill('emítela');
  await page.getByRole('button', { name: 'Enviar mensaje' }).click();

  // La misma confirmación que el botón: total y medidas, sin emitir antes de aceptar.
  const emision = page.getByRole('alertdialog', { name: 'Emitir la cotización' });
  await expect(emision).toBeVisible();
  expect((await leer(page.request, borrador.id)).estado).toBe('borrador');
  const descarga = page.waitForEvent('download');
  await emision.getByRole('button', { name: 'Emitir y generar PDF' }).click();
  await descarga;

  const emitida = await leer(page.request, borrador.id);
  expect(emitida).toMatchObject({ estado: 'emitida', numero: expect.any(Number) });
  await expect(page.getByLabel('Cotización en curso').getByRole('heading', { level: 2 })).toHaveText(`N° ${emitida.numero}`);
});
