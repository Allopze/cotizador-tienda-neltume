import { readFile } from 'node:fs/promises';
import { test, expect, type Locator, type Page } from './fixtures-e2e';
import { accion, crearBorrador, rut, totalDe } from './api-e2e';
import { ADMIN_E2E, iniciarSesion } from './login-e2e';
import { diaMes, diaMesAnio } from '../src/negocio/despachos';
import { pesos } from '../src/negocio/precios';
import { fechaLocal } from '../src/negocio/vigencia';
import { fila as filaDelLibro, leerXlsx, titulos } from './xlsx-lector';
import { RECEPTOR_PRUEBA } from './receptor-prueba';

// Despachos de punta a punta: un pedido con una puerta de Panguipulli y otra de Santiago se prepara por la API
// (emitido, aprobado con factura, con anticipo y sus dos notas) y desde ahí se recorre en la pantalla con clics:
// producción, saldo, fecha programada (atrasada y luego a tiempo), despacho sin guía, guía y seguimiento después,
// completado y vuelta atrás con motivo; al final, el teléfono. Despachos es solo para cuentas administradoras.
// No depende de flujo.e2e.ts: lee los números de sus notas desde la API.

/** Día en Chile desplazado `dias` desde hoy (YYYY-MM-DD). */
const dia = (dias: number) => fechaLocal(new Date(Date.now() + dias * 86_400_000));

const sinScrollHorizontal = (page: Page, contexto: string) =>
  expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), { message: contexto })
    .toBeLessThanOrEqual(0);

/** Confirma el diálogo `titulo` con su botón `aceptar`. */
async function confirmar(page: Page, titulo: string, aceptar: string, texto?: string) {
  const dialogo = page.getByRole('alertdialog', { name: titulo });
  if (texto) await expect(dialogo).toContainText(texto);
  await dialogo.getByRole('button', { name: aceptar, exact: true }).click();
  await expect(dialogo).toBeHidden();
}

test('Despachos: un pedido de dos fábricas, de la producción a completado y vuelta atrás', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await iniciarSesion(page, ADMIN_E2E);
  const r = page.request;
  const sufijo = Date.now().toString(36);
  const cliente = `Constructora Lingue ${sufijo}`;
  const razonSocial = `Lingue Inversiones ${sufijo}`;
  const rutReceptor = rut('76543210');

  // 1-3. Por la API: una puerta de Panguipulli y otra de Santiago, emitida, aprobada con dirección y factura,
  // con el 50 % pagado y sus dos notas de pedido.
  let q = await crearBorrador(r, { cliente, comuna: 'Temuco' });
  q = await accion(r, {
    tipo: 'agregar_producto', id: q.id, actualizada: q.actualizada,
    codigo: 'COZ-R-3-B', cantidad: 1, ancho: 0.85, alto: 2.1, tipoMedida: 'hoja',
  });
  q = await accion(r, { tipo: 'emitir', id: q.id, actualizada: q.actualizada });
  q = await accion(r, {
    tipo: 'aprobar', id: q.id, actualizada: q.actualizada,
    despacho: { direccion: 'Los Robles 1, Temuco', destino: 'Temuco', ...RECEPTOR_PRUEBA },
    facturacion: {
      documento: 'factura',
      receptor: { razonSocial, rut: rutReceptor, giro: 'Construcción', direccion: 'Los Robles 1', comuna: 'Temuco', correo: null },
    },
  });
  const total = await totalDe(r, q.id);
  const anticipo = Math.ceil(total / 2);
  q = await accion(r, { tipo: 'pago', id: q.id, actualizada: q.actualizada, monto: anticipo });
  q = await accion(r, {
    tipo: 'generar_nota', id: q.id, actualizada: q.actualizada,
    asignaciones: [{ indice: 0, fabrica: 'panguipulli' }, { indice: 1, fabrica: 'santiago' }],
  });
  const notas = q.notas as { numero: number; fabrica: string }[];
  const np = (fabrica: string) => notas.find((n) => n.fabrica === fabrica)!.numero;
  const numero = `N° ${q.numero}`;

  // 4. En Despachos (buscado por el cliente) aparece en Producción, con sus dos notas y la factura.
  await page.getByRole('navigation', { name: 'Pantallas' }).getByRole('link', { name: 'Despachos' }).click();
  await expect(page.getByRole('heading', { name: 'Despachos', level: 1 })).toBeVisible();
  await expect(page.getByText('Pedidos con nota de pedido: despacho, facturación y estado. Solo para la tienda.')).toBeVisible();
  await page.getByRole('searchbox', { name: 'Buscar' }).fill(sufijo);
  await expect(page).toHaveURL(new RegExp(`[?&]q=${sufijo}`));
  const fila = page.locator('.desp-tabla tbody tr').filter({ hasText: cliente });
  await expect(fila).toHaveCount(1);
  await expect(page.locator('.desp-tabla tbody tr')).toHaveCount(1);
  await expect(fila).toContainText('Producción · Falta que Panguipulli y Santiago inicien la producción.');
  await expect(fila.getByRole('link', { name: `NP ${np('panguipulli')} · Panguipulli` })).toHaveAttribute('href', /\/api\/documento\/.+\?ver=1$/);
  await expect(fila.getByRole('link', { name: `NP ${np('santiago')} · Santiago` })).toBeVisible();
  await expect(fila).toContainText(`Factura · ${razonSocial} · ${rutReceptor}`);
  await expect(fila).toContainText('Los Robles 1, Temuco');
  await expect(fila).toContainText('Paso 2 de 5: Producción. Falta que Panguipulli y Santiago inicien la producción.');
  await expect(page.getByRole('button', { name: /^Producción \d+$/ })).toBeVisible();

  // 5. Santiago inicia y termina (por la API, como lo registraría la otra vendedora): la fila lo dice al recargar.
  for (const paso of ['iniciar_produccion', 'produccion_terminada'])
    q = await accion(r, { tipo: 'operacion', id: q.id, actualizada: q.actualizada, paso, fabrica: 'santiago' });
  await page.reload();
  await expect(fila).toContainText('Producción · Santiago terminó; falta Panguipulli.');

  // 6. Panguipulli, desde el panel: una sola acción principal, con su confirmación.
  await fila.getByRole('button', { name: numero }).click();
  const panel = page.getByRole('dialog', { name: `Pedido ${numero}` });
  await expect(panel).toBeVisible();
  const etapa = panel.getByRole('region', { name: 'Etapa' });
  await etapa.getByRole('button', { name: 'Iniciar producción en Panguipulli' }).click();
  await confirmar(page, '¿Iniciar producción en Panguipulli?', 'Iniciar producción en Panguipulli', `N° ${np('panguipulli')} · Panguipulli`);
  await etapa.getByRole('button', { name: 'Marcar producción terminada en Panguipulli' }).click();
  await confirmar(page, '¿Producción terminada en Panguipulli?', 'Marcar producción terminada en Panguipulli');
  const saldo = total - anticipo;
  await expect(etapa).toContainText(`Lista para despacho · Falta pagar el saldo: ${pesos(saldo)}.`);
  await expect(fila).toContainText(`Falta pagar el saldo: ${pesos(saldo)}.`);

  // 7. «Registrar pago» abre la cotización; se paga el saldo y, de vuelta, se marca lista para despacho.
  await etapa.getByRole('button', { name: 'Registrar pago' }).click();
  await expect(page).toHaveURL(/\/$/);
  const cotizacion = page.getByLabel('Cotización en curso');
  await cotizacion.getByLabel(/^Monto recibido/).fill(String(saldo));
  await cotizacion.getByRole('button', { name: 'Registrar pago' }).click();
  await expect(cotizacion.locator('.workflow-saldado')).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/despachos\\?q=${sufijo}`));
  await fila.getByRole('button', { name: numero }).click();
  await etapa.getByRole('button', { name: 'Marcar lista para despacho' }).click();
  await confirmar(page, '¿Lista para despacho?', 'Marcar lista para despacho');
  await expect(etapa).toContainText('Despachada · Falta indicar el transportista.');

  // 8. La salida programada para ayer: «Atrasado».
  const despacho = panel.getByRole('region', { name: 'Despacho' });
  const logistica = despacho.locator('form.desp-logistica');
  await logistica.getByLabel('Fecha programada').fill(dia(-1));
  await logistica.getByRole('button', { name: 'Guardar' }).click();
  await expect(logistica.getByRole('status')).toHaveText('Logística guardada.');
  await expect(etapa).toContainText(`Atrasado: debía salir el ${diaMes(dia(-1))}.`);
  await expect(fila.locator('.desp-chip-atrasado')).toHaveText('Atrasado');
  await expect(fila).toContainText(`Sale ${diaMesAnio(dia(-1))}`);

  // 9. Se reprograma para mañana y se anota el transportista.
  await logistica.getByLabel('Fecha programada').fill(dia(1));
  await logistica.getByRole('button', { name: 'Guardar' }).click();
  await expect(logistica.getByRole('status')).toHaveText('Logística guardada.');
  const datos = despacho.locator('form.desp-datos');
  await datos.getByLabel('Transportista').fill('Starken');
  await datos.getByRole('button', { name: 'Guardar' }).click();
  await expect(etapa).toContainText(`Sale el ${diaMes(dia(1))} por Starken.`);
  await expect(fila.locator('.desp-chip-atrasado')).toHaveCount(0);

  // 10. Registrar despacho sin guía: el formulario trae el transportista y hoy; la fila queda «Sin guía».
  await etapa.getByRole('button', { name: 'Registrar despacho' }).click();
  const registrar = etapa.locator('form.desp-registrar');
  await expect(registrar.getByLabel('Transportista')).toHaveValue('Starken');
  await expect(registrar.getByLabel('Fecha de salida')).toHaveValue(dia(0));
  await registrar.getByLabel('Transportista').fill('');
  await registrar.getByRole('button', { name: 'Registrar despacho' }).click();
  await expect(registrar.getByRole('alert')).toHaveText('Indica el transportista.');
  await registrar.getByLabel('Transportista').fill('Starken');
  await registrar.getByRole('button', { name: 'Registrar despacho' }).click();
  await confirmar(page, '¿Registrar el despacho?', 'Registrar despacho', 'Queda registrada la salida con Starken;');
  await expect(etapa).toContainText(`Completada · Salió el ${diaMes(dia(0))} por Starken. Falta confirmar la entrega.`);
  await expect(fila.locator('.desp-chip-sin_guia')).toHaveText('Sin guía');
  await expect(despacho).toContainText('El despacho ya salió: la dirección, el destino y el transportista no se cambian.');

  // 11. La guía y el seguimiento se anotan después de despachar; la búsqueda por guía lo encuentra.
  const guia = `G${sufijo}`.slice(0, 30);
  await logistica.getByLabel('N° de guía').fill(guia);
  await logistica.getByLabel('N° de seguimiento').fill('STK-998877');
  await logistica.getByRole('button', { name: 'Guardar' }).click();
  await expect(logistica.getByRole('status')).toHaveText('Logística guardada.');
  await expect(fila.locator('.desp-chip-sin_guia')).toHaveCount(0);
  await expect(fila).toContainText(guia);
  await expect(fila).toContainText('STK-998877');
  await panel.getByRole('button', { name: 'Cerrar' }).click();
  await expect(panel).toBeHidden();
  await page.getByRole('searchbox', { name: 'Buscar' }).fill(guia);
  await expect(page).toHaveURL(new RegExp(`[?&]q=${guia}`));
  await expect(page.locator('.desp-tabla tbody tr')).toHaveCount(1);
  await expect(fila).toBeVisible();

  // 12. Completado: sale de la vista por omisión y vuelve con «Ver completados».
  await fila.getByRole('button', { name: numero }).click();
  await etapa.getByRole('button', { name: 'Marcar como completada' }).click();
  await confirmar(page, '¿Completar la operación?', 'Marcar como completada');
  await expect(etapa).toContainText('Completada · Completada el');
  await expect(logistica).toHaveCount(0);
  await panel.getByRole('button', { name: 'Cerrar' }).click();
  await expect(page.getByText('Ningún pedido coincide con los filtros.')).toBeVisible();
  await page.getByRole('switch', { name: 'Ver completados' }).check();
  await expect(page).toHaveURL(/completados=true/);
  await expect(fila).toContainText('Completada · Completada el');
  await expect(fila).toContainText('Pedido completo.');

  // 13. «Volver al paso anterior», con motivo: vuelve a despachada y la actividad lo registra.
  await fila.getByRole('button', { name: numero }).click();
  await etapa.getByRole('button', { name: 'Volver al paso anterior' }).click();
  const retroceso = page.getByRole('alertdialog', { name: 'Volver al paso anterior' });
  await retroceso.getByLabel('Motivo').fill('Se marcó completado antes de la entrega');
  await retroceso.getByRole('button', { name: 'Volver al paso anterior' }).click();
  await expect(retroceso).toBeHidden();
  await expect(etapa).toContainText('Completada · Salió el');
  await expect(etapa.getByRole('button', { name: 'Marcar como completada' })).toBeVisible();
  await panel.locator('details.actividad summary').click();
  await expect(panel.locator('details.actividad')).toContainText('Paso operativo anterior: Se marcó completado antes de la entrega');

  // Un comentario interno desde el panel.
  const comentarios = panel.getByRole('region', { name: 'Comentarios internos' });
  await comentarios.getByPlaceholder('Escribe un comentario interno').fill('Llamar antes de entregar');
  await comentarios.getByRole('button', { name: 'Agregar comentario' }).click();
  await expect(comentarios.locator('.desp-comentarios')).toContainText('Llamar antes de entregar');

  // La sección Despacho de la cotización muestra y edita la misma logística (despachada, aún no completada).
  await panel.getByRole('link', { name: 'Abrir cotización' }).click();
  await expect(page).toHaveURL(/\/$/);
  const seccionDespacho = page.locator('#despacho-details');
  await seccionDespacho.locator('summary').click();
  const enCotizacion = seccionDespacho.locator('form.desp-logistica');
  await expect(enCotizacion.getByLabel('N° de guía')).toHaveValue(guia);
  await expect(enCotizacion.getByLabel('Fecha programada')).toHaveValue(dia(1));
  await enCotizacion.getByLabel('N° de seguimiento').fill('STK-112233');
  await enCotizacion.getByRole('button', { name: 'Guardar' }).click();
  await expect(enCotizacion.getByRole('status')).toHaveText('Logística guardada.');
  await page.goBack();
  await expect(fila).toContainText('STK-112233');

  // «Descargar Excel» descarga el listado con los filtros de la pantalla (aquí, la búsqueda por guía).
  const descarga = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Descargar Excel' }).click();
  const exportado = await descarga;
  expect(exportado.suggestedFilename()).toMatch(/^despachos-\d{4}-\d{2}-\d{2}\.xlsx$/);
  const libro = leerXlsx(new Uint8Array(await readFile((await exportado.path())!)));
  expect(titulos(libro).slice(0, 2)).toEqual(['Pedido', 'Cliente']);
  expect(libro.filas).toHaveLength(2);
  expect(filaDelLibro(libro, 1)['Guía'].valor).toBe(guia);
  expect(filaDelLibro(libro, 1)['Seguimiento'].valor).toBe('STK-112233');

  // 14. En el teléfono: tarjetas sin scroll horizontal de 320 a 768 px y la hoja de gestión operable.
  await page.setViewportSize({ width: 390, height: 844 });
  const tarjeta = page.locator('.desp-tarjeta').filter({ hasText: cliente });
  await expect(tarjeta).toBeVisible();
  await expect(page.locator('.desp-tabla')).toHaveCount(0);
  await expect(tarjeta).toContainText('Completada · Salió el');
  for (const ancho of [320, 360, 390, 412, 640, 768]) {
    await page.setViewportSize({ width: ancho, height: 844 });
    await sinScrollHorizontal(page, `Despachos a ${ancho} px`);
    await cabeEnAncho(page, tarjeta, `tarjeta a ${ancho} px`);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await tarjeta.getByRole('button', { name: numero }).click();
  await expect(panel).toBeVisible();
  // A pantalla completa (se espera a que termine la entrada del diálogo, que lo escala un momento).
  await expect.poll(async () => (await panel.boundingBox())?.width ?? 0).toBeGreaterThanOrEqual(389);
  await sinScrollHorizontal(page, 'hoja de gestión a 390 px');
  await comentarios.getByPlaceholder('Escribe un comentario interno').fill('Revisado desde el teléfono');
  await comentarios.getByRole('button', { name: 'Agregar comentario' }).click();
  await expect(comentarios.locator('.desp-comentarios')).toContainText('Revisado desde el teléfono');
  await panel.getByRole('button', { name: 'Cerrar' }).click();
  await expect(panel).toBeHidden();
});

test('Despachos sin pedidos que coincidan y los filtros en la URL', async ({ page }) => {
  await iniciarSesion(page, ADMIN_E2E);
  await page.goto('/despachos?q=no-existe-ningun-pedido&atrasados=true&orden=-salida');
  await expect(page.getByRole('searchbox', { name: 'Buscar' })).toHaveValue('no-existe-ningun-pedido');
  await expect(page.getByRole('checkbox', { name: 'Atrasados' })).toBeChecked();
  await expect(page.getByText('Ningún pedido coincide con los filtros.')).toBeVisible();
  await page.getByRole('button', { name: 'Limpiar filtros' }).first().click();
  await expect(page).toHaveURL(/\/despachos\?orden=-salida$/);
  await expect(page.getByRole('searchbox', { name: 'Buscar' })).toHaveValue('');
});

/** La caja del elemento cabe en el ancho de la ventana (no se corta a los lados). */
async function cabeEnAncho(page: Page, locator: Locator, contexto: string) {
  const caja = await locator.boundingBox();
  const ancho = page.viewportSize()!.width;
  expect(caja, contexto).not.toBeNull();
  expect(caja!.x, contexto).toBeGreaterThanOrEqual(-0.5);
  expect(caja!.x + caja!.width, contexto).toBeLessThanOrEqual(ancho + 0.5);
}
