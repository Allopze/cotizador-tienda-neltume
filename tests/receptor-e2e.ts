import { expect, type Locator, type Page } from '@playwright/test';

// Datos de quien recibe desde la pantalla: la nota de pedido de Panguipulli no se genera sin ellos. Datos ficticios.

export const RECEPTOR_E2E = { nombre: 'Ana Soto', rut: '11.111.111-1', telefono: '+56 9 1234 5678' };

/** «Datos de quien recibe» en Despacho (abierto y visible). */
export const grupoReceptor = (page: Page) => page.getByRole('group', { name: 'Datos de quien recibe' });

/** Escribe un dato de quien recibe y lo guarda con Enter; devuelve el campo (oculto si se guardó). */
export async function escribirReceptor(page: Page, etiqueta: 'Nombre completo' | 'RUT' | 'Teléfono', valor: string) {
  const grupo = grupoReceptor(page);
  await grupo.getByRole('button', { name: new RegExp(`^Editar ${etiqueta.toLowerCase()}`) }).click();
  const campo = grupo.getByLabel(etiqueta, { exact: true });
  await campo.fill(valor);
  await campo.press('Enter');
  return campo;
}

/** Completa los tres datos en Despacho y espera a que cada uno quede guardado. */
export async function completarReceptor(page: Page, datos = RECEPTOR_E2E) {
  await expect(grupoReceptor(page)).toBeVisible();
  for (const [etiqueta, valor] of [
    ['Nombre completo', datos.nombre],
    ['RUT', datos.rut],
    ['Teléfono', datos.telefono],
  ] as const)
    await expect(await escribirReceptor(page, etiqueta, valor)).toBeHidden();
}

/**
 * Después de pedir «Generar nota de pedido» con ítems de Panguipulli y sin quien recibe: acepta el aviso (que ya guardó
 * el reparto), completa los datos en Despacho y vuelve a generar desde `operacion` con el reparto ya elegido.
 */
export async function completarReceptorYGenerar(page: Page, operacion: Locator) {
  const aviso = page.getByRole('alertdialog', { name: 'Faltan los datos de quien recibe' });
  await expect(aviso).toContainText('falta nombre, RUT y teléfono');
  await aviso.getByRole('button', { name: 'Ir a Despacho' }).click();
  await completarReceptor(page);
  await operacion.getByRole('button', { name: /^Generar notas? de pedido$/ }).click();
  await page
    .getByRole('alertdialog', { name: /^¿Generar las notas de pedido\?$/ })
    .getByRole('button', { name: /^Generar notas? de pedido$/ })
    .click();
}
