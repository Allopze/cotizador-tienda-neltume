import { test, expect } from './fixtures-e2e';
import { iniciarSesion } from './login-e2e';

test('crea un producto del catálogo desde el chat general, con costo y precio de venta', async ({ page }) => {
  await iniciarSesion(page);
  // Un nombre propio de esta corrida: un reintento no choca con el producto que dejó el anterior.
  const modelo = `Lican${'abcdefghij'.split('').sort(() => Math.random() - 0.5).slice(0, 5).join('')}`;
  await page
    .getByLabel('Escribe tu pedido')
    .fill(`agrega al catálogo la puerta ${modelo} en lenga de 80 a 85 por 2,00, le cuesta 18.200 + iva y el precio de venta es 36.400 + iva`);
  await page.getByRole('button', { name: 'Enviar mensaje' }).click();

  // El asistente propone el producto con la ganancia calculada y pide confirmarlo.
  const confirmar = page.getByRole('alertdialog', { name: 'Agregar al catálogo' });
  await expect(confirmar).toBeVisible();
  const fila = (nombre: string) => confirmar.locator('dl > div').filter({ hasText: nombre }).locator('dd');
  await expect(fila('Costo de fábrica sin IVA')).toHaveText('$18.200');
  await expect(fila('Precio de venta sin IVA')).toHaveText('$36.400');
  await expect(fila('Ganancia')).toContainText('100 %');
  await expect(page.getByTestId('conversacion')).toContainText('ganancia de 100 %');
  await confirmar.getByRole('button', { name: 'Agregar al catálogo', exact: true }).click();
  await expect(page.getByTestId('conversacion')).toContainText('Agregado al catálogo');

  // Queda en el catálogo y se cotiza a ese precio, no con la ganancia de su categoría.
  const respuesta = await page.request.get(`/api/catalogo?q=${modelo}`);
  const { productos } = (await respuesta.json()) as { productos: { modelo: string; unitario: number; manual: boolean }[] };
  expect(productos).toEqual([expect.objectContaining({ modelo: modelo.toUpperCase(), unitario: 36400, manual: true })]);
});
