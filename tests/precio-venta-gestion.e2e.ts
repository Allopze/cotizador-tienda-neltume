import { test, expect } from './fixtures-e2e';
import { ADMIN_E2E, iniciarSesion } from './login-e2e';

test('Gestionar catálogo muestra y cambia el precio de venta fijo de un producto', async ({ page }) => {
  await iniciarSesion(page, ADMIN_E2E);
  // Un producto propio de esta corrida, con precio de venta fijo: el cambio no toca el catálogo de las demás pruebas.
  const modelo = `Gestion${'abcdefghij'.split('').sort(() => Math.random() - 0.5).slice(0, 5).join('')}`;
  const propuesta = await page.request.post('/api/catalogo', {
    data: {
      tipo: 'manual',
      producto: { modelo, familia: 'PUERTA', madera: 'LENGA', tipo: null, medida: null, anchoMin: 0.8, anchoMax: 0.85, largo: 2, precioNeto: 18200, precioVenta: 36400 },
    },
  });
  const { id } = (await propuesta.json()) as { id: string };
  const confirmado = await page.request.post('/api/catalogo', { data: { tipo: 'confirmar', id } });
  const { producto } = (await confirmado.json()) as { producto: { codigo: string } };

  await page.goto('/catalogo?seccion=manuales');
  await page.getByRole('searchbox', { name: /Buscar por código/ }).fill(producto.codigo);
  const fila = page.getByRole('row').filter({ hasText: `${producto.codigo} ·` });
  const venta = fila.getByRole('cell').nth(3);
  await expect(venta).toContainText('$36.400');
  await expect(venta).toContainText('Precio fijo · ganancia 100 %');

  // Otro precio fijo: la ayuda dice la ganancia mientras se escribe.
  await fila.getByRole('button', { name: `Editar ${producto.codigo}` }).click();
  const dialogo = page.getByRole('dialog');
  const campo = dialogo.getByLabel('Precio de venta sin IVA (opcional)');
  await expect(campo).toHaveValue('36400');
  await campo.fill('40.000');
  await expect(dialogo).toContainText('Se vende siempre a este precio: ganancia de 119,78 %');
  await dialogo.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(dialogo).toHaveCount(0);
  await expect(venta).toContainText('$40.000');
  await expect(venta).toContainText('Precio fijo · ganancia 119,78 %');

  // Vacío vuelve a la ganancia de su categoría.
  await fila.getByRole('button', { name: `Editar ${producto.codigo}` }).click();
  await dialogo.getByLabel('Precio de venta sin IVA (opcional)').fill('');
  await dialogo.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(dialogo).toHaveCount(0);
  await expect(venta).not.toContainText('Precio fijo');
  await expect(venta).not.toContainText('$40.000');
});
