import { test, expect, type Page } from './fixtures-e2e';
import { iniciarSesion } from './login-e2e';

// Separadores del detalle: un título, un espacio o una línea entre los productos. Se agregan con «+ Separador», se
// mueven con sus flechas, se quitan y vuelven con Deshacer, y el título se corrige en el lugar.

async function agregarPuerta(page: Page, ancho: string) {
  await page.getByRole('button', { name: /Agregar producto/ }).first().click();
  const dialogo = page.getByRole('dialog', { name: 'Agregar producto' });
  await dialogo.getByLabel('Busca por modelo, madera, medida o código').fill('HUIL-O-3-B');
  await dialogo.locator('.producto-resultados button').first().click();
  await dialogo.getByLabel('Ancho (m)', { exact: true }).fill(ancho);
  await dialogo.getByLabel('La medida corresponde a').selectOption('hoja');
  await dialogo.getByRole('button', { name: 'Agregar al pedido' }).click();
  await expect(dialogo).toHaveCount(0);
}

/** Las filas del detalle en orden: «producto» o el texto del separador. */
async function filas(page: Page) {
  return page
    .getByLabel('Cotización en curso')
    .locator('.table-wrap tbody > tr:not(.item-editor-row)')
    .evaluateAll((trs) =>
      trs.map((tr) =>
        tr.classList.contains('fila-separador-titulo')
          ? `[${tr.querySelector('.separador-titulo')?.textContent?.replace('✎', '').trim()}]`
          : tr.classList.contains('fila-separador-linea')
            ? '[línea]'
            : tr.classList.contains('fila-separador-espacio')
              ? '[espacio]'
              : 'producto',
      ),
    );
}

test('un título se agrega, se mueve, se corrige y se quita; Deshacer lo devuelve', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await iniciarSesion(page);
  const panel = page.getByLabel('Cotización en curso');
  await agregarPuerta(page, '0,8');
  await agregarPuerta(page, '0,82');

  const agregar = panel.locator('.items-heading-actions-desktop .separador-agregar');
  await agregar.locator('summary').click();
  await agregar.getByLabel('Texto del título').fill('Puertas interiores');
  await agregar.getByLabel('Dónde').selectOption({ label: 'Antes del primer producto' });
  await agregar.getByRole('button', { name: 'Agregar', exact: true }).click();
  await expect.poll(() => filas(page)).toEqual(['[Puertas interiores]', 'producto', 'producto']);
  await expect(agregar.locator('form')).toBeHidden();

  // Una línea al final, desde el mismo control.
  await agregar.locator('summary').click();
  await agregar.getByLabel('Línea').check();
  await agregar.getByRole('button', { name: 'Agregar', exact: true }).click();
  await expect.poll(() => filas(page)).toEqual(['[Puertas interiores]', 'producto', 'producto', '[línea]']);
  await page.screenshot({ path: test.info().outputPath('separadores-escritorio.png'), fullPage: true });

  // Bajar el título lo deja entre los dos productos; subir el segundo producto lo pasa sobre el título.
  await panel.getByRole('button', { name: 'Mover título «Puertas interiores» hacia abajo' }).click();
  await expect.poll(() => filas(page)).toEqual(['producto', '[Puertas interiores]', 'producto', '[línea]']);
  await panel.getByRole('button', { name: /^Mover ítem 2 hacia arriba/ }).click();
  await expect.poll(() => filas(page)).toEqual(['producto', 'producto', '[Puertas interiores]', '[línea]']);

  // El título se corrige en el lugar.
  await panel.locator('.fila-separador-titulo').getByRole('button').first().click();
  await panel.locator('.fila-separador-titulo input').fill('Baños');
  await panel.locator('.fila-separador-titulo').getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect.poll(() => filas(page)).toEqual(['producto', 'producto', '[Baños]', '[línea]']);

  await panel.getByRole('button', { name: 'Quitar título «Baños»' }).click();
  await expect.poll(() => filas(page)).toEqual(['producto', 'producto', '[línea]']);
  await panel.locator('.items-heading-actions-desktop').getByRole('button', { name: 'Deshacer' }).click();
  await expect.poll(() => filas(page)).toEqual(['producto', 'producto', '[Baños]', '[línea]']);

  // «Separador debajo» de un producto: el formulario se abre bajo él y el separador queda pegado a ese producto, antes
  // del título que ya estaba en ese lugar.
  await panel.getByRole('button', { name: /^Separador debajo del ítem 2/ }).click();
  const fila = panel.locator('.fila-separador-nuevo');
  await expect(fila.getByLabel('Texto del título')).toBeFocused();
  await expect(fila.getByLabel('Dónde')).toHaveValue('2');
  await page.screenshot({ path: test.info().outputPath('separador-debajo.png'), fullPage: true });
  await fila.getByLabel('Espacio en blanco').check();
  await fila.getByRole('button', { name: 'Agregar', exact: true }).click();
  await expect(fila).toHaveCount(0);
  await expect.poll(() => filas(page)).toEqual(['producto', 'producto', '[espacio]', '[Baños]', '[línea]']);
  await expect(panel.getByRole('button', { name: /^Separador debajo del ítem 2/ })).toBeFocused();

  await page.setViewportSize({ width: 390, height: 844 });
  await panel.locator('.fila-separador-titulo').scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath('separadores-telefono.png'), fullPage: true });
});
