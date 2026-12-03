import { test, expect } from './fixtures-e2e';
import { crearBorrador, rut } from './api-e2e';
import { iniciarSesion } from './login-e2e';

test('«guarda este cliente» en el chat lo registra entre los clientes frecuentes, tras confirmarlo', async ({ page }) => {
  await iniciarSesion(page);
  // Un RUT propio de esta corrida: no choca con un cliente que ya registró otra prueba.
  const rutCuerpo = String(30_000_000 + Math.floor(Math.random() * 9_000_000));
  const nombre = `Cliente chat E2E ${rutCuerpo}`;
  const borrador = await crearBorrador(page.request, { cliente: nombre, rutCuerpo });
  await page.goto(`/?cotizacion=${encodeURIComponent(borrador.id)}`);
  const verConversacion = page.getByRole('button', { name: 'Ver conversación →' });
  if (await verConversacion.isVisible()) await verConversacion.click();
  await page.getByLabel('Escribe tu pedido').fill('guarda este cliente');
  await page.getByRole('button', { name: 'Enviar mensaje' }).click();

  const confirmar = page.getByRole('alertdialog', { name: '¿Registrar el cliente?' });
  await expect(confirmar.locator('dl > div').filter({ hasText: 'Nombre' }).locator('dd')).toHaveText(nombre);
  await confirmar.getByRole('button', { name: 'Registrar cliente', exact: true }).click();
  await expect(page.getByTestId('conversacion')).toContainText(`Listo. Se registra ${nombre}`);
  const r = await page.request.get(`/api/clientes?rut=${encodeURIComponent(rut(rutCuerpo))}`);
  expect(((await r.json()) as { cliente: { nombre: string } | null }).cliente?.nombre).toBe(nombre);
});
