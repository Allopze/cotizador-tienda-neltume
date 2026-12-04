import { test, expect, type Page } from './fixtures-e2e';
import { iniciarSesion } from './login-e2e';

async function agregarPuerta(page: Page, cantidad = 3, ancho = '0.8') {
  await page.getByRole('button', { name: /Agregar producto/ }).first().click();
  const dialogo = page.getByRole('dialog', { name: 'Agregar producto' });
  await dialogo.getByLabel('Busca por modelo, madera, medida o código').fill('HUIL-O-3-B');
  await dialogo.locator('.producto-resultados button').first().click();
  await dialogo.getByLabel('Cantidad', { exact: true }).fill(String(cantidad));
  await dialogo.getByLabel('Ancho (m)', { exact: true }).fill(ancho);
  await dialogo.getByLabel('La medida corresponde a').selectOption('hoja');
  await dialogo.getByRole('button', { name: 'Agregar al pedido' }).click();
  await expect(dialogo).toHaveCount(0);
  await expect(page.getByLabel('Cotización en curso').getByText('HUIL-O-3-B', { exact: true }).first()).toBeVisible();
}

test('reordena con controles accesibles, persiste el orden y deshace/rehace con teclado', async ({ page }) => {
  const erroresConsola: string[] = [];
  page.on('console', (mensaje) => {
    if (mensaje.type() === 'error') erroresConsola.push(mensaje.text());
  });
  page.on('pageerror', (error) => erroresConsola.push(error.message));
  await iniciarSesion(page);
  const nueva = page.getByRole('button', { name: 'Nueva cotización' });
  if (await nueva.count()) await nueva.click();
  await agregarPuerta(page, 1, '0.8');
  await agregarPuerta(page, 2, '0.81');
  await agregarPuerta(page, 3, '0.82');
  const panel = page.getByLabel('Cotización en curso');
  const cantidades = async () =>
    Promise.all(
      [0, 1, 2].map((i) =>
        panel.locator(`#producto-${i} .celda-cantidad .campo-valor-boton > span:first-child`).innerText(),
      ),
  );
  await expect.poll(cantidades).toEqual(['1', '2', '3']);

  await panel.locator('#producto-2').evaluate((origen) => {
    const destino = document.querySelector('#producto-0');
    if (!destino) throw new Error('No se encontró el destino del arrastre.');
    const dataTransfer = new DataTransfer();
    origen.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer }));
    destino.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer }));
    destino.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }));
    origen.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer }));
  });
  await expect.poll(cantidades).toEqual(['3', '1', '2']);
  await panel.getByRole('button', { name: /Mover ítem 2 hacia arriba/ }).click();
  await expect.poll(cantidades).toEqual(['1', '3', '2']);
  await expect(panel.getByRole('button', { name: 'Deshacer', exact: true })).toBeEnabled();
  await panel.getByRole('button', { name: 'Deshacer', exact: true }).click();
  await expect.poll(cantidades).toEqual(['3', '1', '2']);
  await page.keyboard.press('Control+z');
  await expect.poll(cantidades).toEqual(['1', '2', '3']);
  await page.keyboard.press('Control+Shift+z');
  await expect.poll(cantidades).toEqual(['3', '1', '2']);
  await page.keyboard.press('Control+Shift+z');
  await expect.poll(cantidades).toEqual(['1', '3', '2']);

  await panel.locator('#producto-0 .celda-cantidad .campo-valor-boton').click();
  await panel.getByLabel(/^Cantidad de/).fill('4');
  await panel.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect.poll(cantidades).toEqual(['4', '3', '2']);
  await page.keyboard.press('Control+z');
  await expect.poll(cantidades).toEqual(['1', '3', '2']);
  await page.keyboard.press('Control+y');
  await expect.poll(cantidades).toEqual(['4', '3', '2']);

  const listado = await (await page.request.get('/api/accion?porPagina=1')).json();
  const id = listado.cotizaciones[0].id as string;
  await page.goto(`/?cotizacion=${encodeURIComponent(id)}`);
  await expect(page).toHaveURL(/\/$/); // el router limpió la URL: ya no hay viaje en curso
  await expect(panel.locator('#producto-0')).toBeVisible();
  await expect.poll(cantidades).toEqual(['4', '3', '2']);
  expect(erroresConsola).toEqual([]);
});

test('desktop: catálogo, edición compacta, scroll de página y resumen persistente', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await iniciarSesion(page);
  await agregarPuerta(page);
  const panel = page.getByLabel('Cotización en curso');
  const barra = page.getByLabel('Resumen y acciones de la cotización');
  await expect(panel.locator('.item-details')).not.toHaveAttribute('open');
  await expect(panel.locator('.quote-details[open]')).toHaveCount(0);
  await expect(barra).toBeInViewport();
  await expect(barra).toContainText('IVA incluido · CLP');
  await expect(panel.getByRole('button', { name: 'Editar precio unitario', exact: true })).toContainText('$');
  await page.screenshot({ path: 'test-results/cotizador-desktop.png' });
  await panel.getByRole('button', { name: /^Editar cantidad de/ }).click();
  await panel.getByLabel(/^Cantidad de/).fill('4');
  await panel.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(panel.locator('.quote-change-note')).toContainText('Cantidad: 3 → 4');
  await expect(panel.locator('#producto-0')).toHaveClass(/item-actualizado/);

  await panel.locator('.item-details > summary').click();
  await panel.getByRole('button', { name: /^Editar ancho \(m\)/ }).click();
  await expect(panel.getByLabel('Ancho (m)', { exact: true })).toHaveValue('0,8');
  await panel.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await panel.locator('.quote-client-section > summary').click();
  await panel.locator('.quote-details > summary').filter({ hasText: 'Despacho' }).click();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollHeight > innerHeight))
    .toBe(true);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(barra).toBeInViewport();
  await expect(barra.getByRole('button', { name: 'Emitir y generar PDF', exact: true })).toBeInViewport();
  await page.screenshot({ path: 'test-results/cotizador-desktop-scroll.png', fullPage: true });

  await page.evaluate(() => window.scrollTo(0, 0));
  const esperarPanelAbierto = async () => {
    // «Abrir asistente» anima grid-template-columns 160 ms desde 76 px: esperar a que termine evita medir
    // el separador en movimiento y soltar mouse.down() fuera del asa.
    await expect
      .poll(() =>
        page.evaluate(() => {
          const ws = document.querySelector('.pantalla-cotizador .workspace');
          const panelChat = document.getElementById('panel-pedido');
          if (!ws || !panelChat) return false;
          return (
            panelChat.getBoundingClientRect().width >= 280 &&
            !ws.getAnimations().some((a) => a.playState === 'running')
          );
        }),
      )
      .toBe(true);
  };
  await page.getByRole('button', { name: 'Contraer asistente', exact: false }).click();
  await expect(page.getByLabel('Escribe tu pedido')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Abrir asistente', exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Abrir asistente', exact: false }).click();
  await expect(page.getByLabel('Escribe tu pedido')).toBeVisible();
  await esperarPanelAbierto();

  const resizer = page.getByRole('separator', { name: 'Ajustar el ancho de la conversación' });
  const chat = page.locator('#panel-pedido');
  const anchoInicial = (await chat.boundingBox())!.width;
  const cajaResizer = (await resizer.boundingBox())!;
  await page.mouse.move(cajaResizer.x + cajaResizer.width / 2, cajaResizer.y + 80);
  await page.mouse.down();
  await expect(resizer).toHaveAttribute('data-arrastrando', 'si');
  await page.mouse.move(
    cajaResizer.x + cajaResizer.width / 2 + 120,
    cajaResizer.y + 80,
    { steps: 6 },
  );
  await page.mouse.up();
  await expect
    .poll(async () => (await chat.boundingBox())?.width ?? 0)
    .toBeGreaterThan(anchoInicial + 80);
  expect(await page.evaluate(() => localStorage.getItem('neltume:ancho-chat'))).not.toBeNull();

  await resizer.focus();
  const anchoArrastrado = (await chat.boundingBox())!.width;
  await page.keyboard.press('ArrowLeft');
  await expect
    .poll(async () => (await chat.boundingBox())?.width ?? 0)
    .toBeLessThan(anchoArrastrado - 10);

  await page.getByRole('button', { name: 'Contraer asistente', exact: false }).click();
  await expect(resizer).toBeHidden();
  await expect(page.getByLabel('Escribe tu pedido')).toBeHidden();
  await page.getByRole('button', { name: 'Abrir asistente', exact: false }).click();
  await expect(resizer).toBeVisible();
  await expect(page.getByLabel('Escribe tu pedido')).toBeVisible();
  await esperarPanelAbierto();

  for (const [width, height] of [
    [1280, 720],
    [1024, 768],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(barra).toBeInViewport();
  }
});

test('los pendientes abren su editor y el total se identifica como parcial', async ({ page }) => {
  await iniciarSesion(page);
  await page.getByLabel('Escribe tu pedido').fill('3 Pillo oregón 80×210 para Juan Pérez, Temuco');
  await page.getByRole('button', { name: 'Enviar mensaje' }).click();
  const panel = page.getByLabel('Cotización en curso');
  await expect(panel.locator('.item-details')).toHaveAttribute('open');
  await expect(panel.locator('.quote-toolbar')).toContainText('Total parcial');
  // Cuánto del pedido suma ya el total parcial, y una línea por causa pendiente.
  await expect(panel.locator('.quote-toolbar')).toContainText('0 de 1 ítems con precio');
  await expect(panel.locator('.ayuda-pendientes li')).toHaveCount(1);
  await expect(panel.getByRole('button', { name: 'Emitir y generar PDF', exact: true })).toBeDisabled();
  await panel.getByRole('button', { name: /^Confirmar Huilo Huilo/ }).click();
  await expect(panel.locator('.quote-toolbar')).toContainText('Total del pedido');
  await panel.getByRole('button', { name: 'Resolver medida' }).click();
  await panel.getByRole('button', { name: 'Medida de hoja' }).click();
  await expect(panel.getByRole('button', { name: 'Emitir y generar PDF', exact: true })).toBeEnabled();
});

test('móvil: cambia entre pedido y cotización conservando texto y resumen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await iniciarSesion(page);
  await page.getByRole('button', { name: 'Cotización', exact: true }).click();
  await agregarPuerta(page);
  const barra = page.getByLabel('Resumen y acciones de la cotización');
  await expect(barra).toBeInViewport();
  await page.getByRole('button', { name: 'Pedido', exact: true }).click();
  await page.getByLabel('Escribe tu pedido').fill('Agregar observación de entrega');
  await page.getByRole('button', { name: 'Cotización', exact: true }).click();
  await expect(page.getByLabel('Escribe tu pedido')).toBeHidden();
  await expect(barra).toBeInViewport();
  await page.getByRole('button', { name: 'Pedido', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pedido', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByLabel('Escribe tu pedido')).toBeVisible();
  await expect(page.getByLabel('Escribe tu pedido')).toHaveValue('Agregar observación de entrega');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Cotización', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Cotización', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByLabel('Escribe tu pedido')).toBeHidden();
  await page.screenshot({ path: 'test-results/cotizador-mobile.png' });
});

test('móvil: resuelve hoja o vano en la línea y revisa las medidas antes de emitir', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await iniciarSesion(page);
  await page.getByRole('button', { name: 'Cotización', exact: true }).click();
  await page.getByRole('button', { name: /Agregar producto/ }).first().click();
  const producto = page.getByRole('dialog', { name: 'Agregar producto' });
  await producto.getByLabel('Busca por modelo, madera, medida o código').fill('HUIL-O-3-B');
  await producto.locator('.producto-resultados button').first().click();
  await producto.getByLabel('Ancho (m)', { exact: true }).fill('0.82');
  await producto.getByRole('button', { name: 'Agregar al pedido' }).click();
  const panel = page.getByLabel('Cotización en curso');
  await expect(panel.getByRole('button', { name: 'Resolver medida' })).toBeVisible();
  await expect(panel.getByRole('group', { name: 'Medida del ítem 1' })).toBeVisible();
  await panel.getByRole('button', { name: 'Resolver medida' }).click();
  await expect(panel.getByRole('button', { name: 'Medida de hoja' })).toBeFocused();
  await panel.getByRole('button', { name: 'Medida de hoja' }).click();
  await expect(panel.getByRole('button', { name: 'Emitir y generar PDF', exact: true })).toBeEnabled();
  await panel.getByRole('button', { name: 'Emitir y generar PDF', exact: true }).click();
  const confirmar = page.getByRole('alertdialog', { name: 'Emitir la cotización' });
  await expect(confirmar).toContainText('Productos y medidas');
  await expect(confirmar).toContainText('Hoja');
  await expect(confirmar).toContainText('Total a emitir');
  await confirmar.getByRole('button', { name: 'Cancelar' }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/cotizador-mobile-medida.png' });
});

test('el razonamiento del asistente se elige junto al chat, viaja con el mensaje y se recuerda', async ({ page }) => {
  await iniciarSesion(page);
  const compositor = page.locator('form.composer');
  const selector = compositor.getByLabel('Razonamiento');
  await expect(selector).toBeVisible();
  await expect(selector).toHaveValue('high');
  await selector.selectOption('medium');
  const peticion = page.waitForRequest(
    (r) => r.url().endsWith('/api/accion') && r.method() === 'POST' && r.postDataJSON()?.tipo === 'chat',
  );
  await compositor.getByLabel('Escribe tu pedido').fill('2 Molco lenga de 80x200');
  await compositor.getByRole('button', { name: 'Enviar mensaje' }).click();
  expect((await peticion).postDataJSON().razonamiento).toBe('medium');
  await page.reload();
  await expect(page.locator('form.composer').getByLabel('Razonamiento')).toHaveValue('medium');
});
