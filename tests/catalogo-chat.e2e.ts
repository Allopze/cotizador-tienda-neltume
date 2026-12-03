import { test, expect } from './fixtures-e2e';
import { ADMIN_E2E, iniciarSesion } from './login-e2e';

test('cambia el precio de venta de un producto del catálogo desde el chat, tras confirmarlo', async ({ page }) => {
  await iniciarSesion(page, ADMIN_E2E);
  // Un producto propio de esta corrida: el cambio no toca el catálogo que usan las demás pruebas.
  const modelo = `Catchat${'abcdefghij'.split('').sort(() => Math.random() - 0.5).slice(0, 5).join('')}`;
  const enviar = async (texto: string) => {
    await page.getByLabel('Escribe tu pedido').fill(texto);
    await page.getByRole('button', { name: 'Enviar mensaje' }).click();
  };
  const precio = async () => {
    const r = await page.request.get(`/api/catalogo?q=${modelo}`);
    return ((await r.json()) as { productos: { unitario: number }[] }).productos.map((p) => p.unitario);
  };
  await enviar(`agrega al catálogo la puerta ${modelo} en lenga de 80 a 85 por 2,00, le cuesta 18.200 + iva y el precio de venta es 36.400 + iva`);
  await page.getByRole('alertdialog', { name: 'Agregar al catálogo' }).getByRole('button', { name: 'Agregar al catálogo', exact: true }).click();
  await expect(page.getByTestId('conversacion')).toContainText('Agregado al catálogo');
  expect(await precio()).toEqual([36400]);

  await enviar(`en el catálogo la ${modelo} lenga de 80 a 85 por 2,00 véndela a 40.000 + iva`);
  const confirmar = page.getByRole('alertdialog', { name: '¿Cambiar el producto del catálogo?' });
  await expect(confirmar.locator('dl > div').filter({ hasText: 'Precio de venta sin IVA' }).locator('dd')).toContainText('$36.400 → $40.000');
  // Nada cambia hasta confirmarlo.
  expect(await precio()).toEqual([36400]);
  await confirmar.getByRole('button', { name: 'Guardar cambio', exact: true }).click();
  await expect(page.getByTestId('conversacion')).toContainText('Listo.');
  expect(await precio()).toEqual([40000]);
});
