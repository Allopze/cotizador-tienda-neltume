import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { test, expect, type APIRequestContext, type Page } from './fixtures-e2e';
import { accion, crearEmitida, leer, totalDe, type CotizacionApi } from './api-e2e';
import { DIR_E2E, iniciarSesion } from './login-e2e';
import { escribirReceptor, grupoReceptor } from './receptor-e2e';
import { abrirBaseDatos } from '../src/servidor/base-datos';

// «Datos de quien recibe» en la nota de pedido de Panguipulli, de punta a punta y en secuencia: cada paso parte del
// estado que dejó el anterior. Sin los datos o con un RUT inválido el servidor rechaza; con datos válidos los guarda
// normalizados y la nota los imprime; una nota de Santiago no los pide ni los muestra; y una nota de Panguipulli
// anterior a pedirlos se abre igual, con «No informado». No depende de flujo.e2e.ts: lee sus números desde la API.

type Nota = { numero: number; fabrica?: string; pdf: string; despacho: Record<string, unknown> };
const notas = (q: CotizacionApi) => q.notas as Nota[];
const despacho = (q: CotizacionApi) => (q.despacho ?? {}) as Record<string, unknown>;

/** Respuesta cruda de POST /api/accion: para revisar un rechazo del servidor. */
async function intentar(request: APIRequestContext, data: Record<string, unknown>) {
  const r = await request.post('/api/accion', { data });
  return { status: r.status(), cuerpo: (await r.json()) as { codigo?: string; error?: string } };
}

/** Texto de un PDF emitido, como lo entrega la app (todas sus páginas). */
async function textoPdf(request: APIRequestContext, archivo: string) {
  const r = await request.get(`/api/documento/${archivo}?ver=1`);
  expect(r.status(), archivo).toBe(200);
  expect(r.headers()['content-type']).toBe('application/pdf');
  const tarea = getDocument({ data: new Uint8Array(await r.body()), useSystemFonts: true });
  const doc = await tarea.promise;
  let texto = '';
  for (let p = 1; p <= doc.numPages; p++)
    texto += ` ${(await (await doc.getPage(p)).getTextContent()).items.map((i) => ('str' in i ? i.str : '')).join(' ')}`;
  await tarea.destroy();
  return texto.replace(/\s+/g, ' ');
}

/** Emitida, aprobada sin quien recibe y con el anticipo: lista para generar la nota. */
async function conAnticipo(request: APIRequestContext, cliente: string) {
  let q = await crearEmitida(request, { cliente });
  q = await accion(request, {
    tipo: 'aprobar', id: q.id, actualizada: q.actualizada,
    despacho: { direccion: 'Camino a Coñaripe km 4', transporte: 'Starken' },
  });
  return accion(request, { tipo: 'pago', id: q.id, actualizada: q.actualizada, monto: Math.ceil((await totalDe(request, q.id)) / 2) });
}

const abrir = async (page: Page, q: CotizacionApi) => {
  await page.goto(`/?cotizacion=${encodeURIComponent(q.id)}`);
  await expect(page).toHaveURL(/\/$/);
};

test.describe.serial('nota de pedido de Panguipulli: datos de quien recibe', () => {
  const sufijo = Date.now().toString(36);
  /** La cotización de Panguipulli que recorren los pasos 1 a 3 y 5. */
  let pangui: CotizacionApi;
  let notaPangui: Nota;

  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await iniciarSesion(page);
  });

  test('1. sin los datos de quien recibe, el servidor rechaza la nota de Panguipulli y no la genera', async ({ page }) => {
    const r = page.request;
    pangui = await conAnticipo(r, `Constructora Receptor ${sufijo}`);
    const rechazo = await intentar(r, { tipo: 'generar_nota', fabrica: 'panguipulli', id: pangui.id, actualizada: pangui.actualizada });
    expect(rechazo.status).toBe(400);
    expect(rechazo.cuerpo.codigo).toBe('receptor_incompleto');
    expect(rechazo.cuerpo.error).toContain('falta nombre, RUT y teléfono');
    expect(notas(await leer(r, pangui.id))).toEqual([]);

    // En la pantalla, «Generar» se detiene antes y lleva a Despacho, con el reparto ya guardado.
    await abrir(page, pangui);
    const operacion = page.getByLabel('Cotización en curso');
    await expect(page.locator('#despacho-details').getByRole('group', { name: 'Datos de quien recibe' })).toHaveCount(0);
    await operacion.getByRole('button', { name: /^Generar notas? de pedido$/ }).click();
    const reparto = page.getByRole('alertdialog', { name: '¿Generar las notas de pedido?' });
    await reparto.getByRole('button', { name: 'Todo a Panguipulli' }).click();
    await reparto.getByRole('button', { name: 'Generar nota de pedido', exact: true }).click();
    const aviso = page.getByRole('alertdialog', { name: 'Faltan los datos de quien recibe' });
    await expect(aviso).toContainText('falta nombre, RUT y teléfono');
    await aviso.getByRole('button', { name: 'Ir a Despacho' }).click();
    await expect(grupoReceptor(page)).toBeVisible();
    await expect(grupoReceptor(page)).toContainText('Obligatorios para generar la nota de pedido de Panguipulli.');
    pangui = await leer(r, pangui.id);
    expect(notas(pangui)).toEqual([]);
  });

  test('2. con un RUT de dígito verificador incorrecto, el servidor lo rechaza y la nota sigue sin generarse', async ({ page }) => {
    const r = page.request;
    const rechazo = await intentar(r, {
      tipo: 'despacho', id: pangui.id, actualizada: pangui.actualizada,
      despacho: { recibeNombre: 'Ana María Soto', recibeRut: '12.345.678-9', recibeTelefono: '+56 9 8765 4321' },
    });
    expect(rechazo.status).toBe(400);
    expect(rechazo.cuerpo.codigo).toBe('rut_invalido');
    // El mensaje no repite el RUT.
    expect(rechazo.cuerpo.error).not.toContain('12.345.678');
    expect(despacho(await leer(r, pangui.id))).not.toHaveProperty('recibeRut');
    const nota = await intentar(r, { tipo: 'generar_nota', fabrica: 'panguipulli', id: pangui.id, actualizada: pangui.actualizada });
    expect(nota.cuerpo.codigo).toBe('receptor_incompleto');

    // La pantalla avisa lo mismo antes de enviar.
    await abrir(page, pangui);
    await page.locator('#despacho-details > summary').click();
    const campo = await escribirReceptor(page, 'RUT', '12.345.678-9');
    await expect(grupoReceptor(page).getByRole('alert')).toContainText('El RUT de quien recibe no es válido');
    await expect(campo).toBeVisible();
    await campo.press('Escape');
  });

  test('3. con datos válidos se guardan normalizados y la nota los imprime tras la dirección de despacho', async ({ page }) => {
    const r = page.request;
    await abrir(page, pangui);
    await page.locator('#despacho-details > summary').click();
    for (const [etiqueta, valor] of [
      ['Nombre completo', '  Ana   María  Soto '],
      ['RUT', '12.345.678-5'],
      ['Teléfono', '9 8765 4321'],
    ] as const)
      await expect(await escribirReceptor(page, etiqueta, valor)).toBeHidden();
    // Lo guardado, formateado para leer.
    await expect(grupoReceptor(page)).toContainText('Ana María Soto');
    await expect(grupoReceptor(page)).toContainText('12.345.678-5');
    await expect(grupoReceptor(page)).toContainText('+56 9 8765 4321');
    pangui = await leer(r, pangui.id);
    expect(despacho(pangui)).toMatchObject({ recibeNombre: 'Ana María Soto', recibeRut: '12345678-5', recibeTelefono: '+56987654321' });

    const operacion = page.getByLabel('Cotización en curso');
    const descarga = page.waitForEvent('download');
    await operacion.getByRole('button', { name: /^Generar notas? de pedido$/ }).click();
    await page.getByRole('alertdialog', { name: '¿Generar las notas de pedido?' }).getByRole('button', { name: 'Generar nota de pedido', exact: true }).click();
    expect((await descarga).suggestedFilename()).toMatch(/^Neltume - Nota de pedido N\.º \d+ Panguipulli\.pdf$/);
    await expect(operacion.locator('.workflow-notas li').filter({ hasText: 'Fábrica Panguipulli' })).toContainText(
      'Quien recibe: Ana María Soto',
    );
    pangui = await leer(r, pangui.id);
    [notaPangui] = notas(pangui);
    expect(notaPangui.fabrica).toBe('panguipulli');
    expect(notaPangui.despacho).toMatchObject({ recibeNombre: 'Ana María Soto', recibeRut: '12345678-5', recibeTelefono: '+56987654321' });
    // En el documento: justo después de la dirección de despacho y antes del transporte, con RUT y celular formateados.
    const pdf = await textoPdf(r, notaPangui.pdf);
    const orden = [
      'Dirección de despacho',
      'Camino a Coñaripe km 4',
      'Datos de quien recibe',
      'Nombre Ana María Soto',
      'RUT 12.345.678-5',
      'Teléfono +56 9 8765 4321',
      'Transporte Starken',
    ].map((parte) => pdf.indexOf(parte));
    expect(orden, pdf).not.toContain(-1);
    expect(orden).toEqual([...orden].sort((a, b) => a - b));
  });

  test('4. una nota fuera del alcance (Santiago) no pide ni muestra los datos de quien recibe', async ({ page }) => {
    const r = page.request;
    let q = await conAnticipo(r, `Inmobiliaria Santiago ${sufijo}`);
    q = await accion(r, { tipo: 'asignar_fabricas', id: q.id, actualizada: q.actualizada, asignaciones: [{ indice: 0, fabrica: 'santiago' }] });
    await abrir(page, q);
    await page.locator('#despacho-details > summary').click();
    await expect(page.locator('#despacho-details')).toContainText('Dirección de despacho');
    await expect(grupoReceptor(page)).toHaveCount(0);
    const descarga = page.waitForEvent('download');
    const operacion = page.getByLabel('Cotización en curso');
    await operacion.getByRole('button', { name: /^Generar notas? de pedido$/ }).click();
    await page.getByRole('alertdialog', { name: '¿Generar las notas de pedido?' }).getByRole('button', { name: 'Generar nota de pedido', exact: true }).click();
    expect((await descarga).suggestedFilename()).toMatch(/Santiago\.pdf$/);
    await expect(operacion.locator('.workflow-notas li').filter({ hasText: 'Fábrica Santiago' })).not.toContainText('Quien recibe');
    q = await leer(r, q.id);
    const [nota] = notas(q);
    expect(nota.fabrica).toBe('santiago');
    expect(nota.despacho).not.toHaveProperty('recibeRut');
    expect(await textoPdf(r, nota.pdf)).not.toContain('Datos de quien recibe');
  });

  test('5. una nota de Panguipulli anterior a pedir los datos se abre sin error y dice «No informado»', async ({ page }) => {
    const r = page.request;
    // Como la dejó la migración v33: la nota existe y sus columnas de quien recibe están vacías.
    const db = abrirBaseDatos(`${DIR_E2E}/cotizador.sqlite`, { permitirJsonLegado: true });
    db.prepare('UPDATE notas_pedido SET recibe_nombre = NULL, recibe_rut = NULL, recibe_telefono = NULL WHERE pdf = ?').run(
      notaPangui.pdf,
    );
    const antigua = notas(await leer(r, pangui.id))[0];
    expect(antigua.despacho).not.toHaveProperty('recibeNombre');

    await abrir(page, pangui);
    const operacion = page.getByLabel('Cotización en curso');
    await expect(operacion.locator('.workflow-notas li').filter({ hasText: 'Fábrica Panguipulli' })).toContainText(
      'Quien recibe: No informado',
    );
    // «Ver» abre el PDF emitido, que se entrega igual: un documento emitido no se vuelve a imprimir.
    const ver = operacion.getByRole('link', { name: new RegExp(`^Ver nota de pedido N° ${antigua.numero} · Panguipulli`) });
    await expect(ver).toHaveAttribute('href', `/api/documento/${antigua.pdf}?ver=1`);
    expect(await textoPdf(r, antigua.pdf)).toContain(`N.º ${antigua.numero}`);
  });
});
