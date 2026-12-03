import { test, expect } from './fixtures-e2e';
import { crearEmitida, leer } from './api-e2e';
import { iniciarSesion } from './login-e2e';

test('registra un pago desde el chat general de una cotización aprobada, tras confirmarlo', async ({ page }) => {
  await iniciarSesion(page);
  const aprobada = await crearEmitida(page.request, { aprobar: true, cliente: 'Pago por chat E2E' });
  await page.goto(`/?cotizacion=${encodeURIComponent(aprobada.id)}`);
  // Abierta desde el historial, la conversación está plegada: se abre para escribir.
  await page.getByRole('button', { name: 'Ver conversación →' }).click();
  await page.getByLabel('Escribe tu pedido').fill('el cliente pagó $123.456 por transferencia');
  await page.getByRole('button', { name: 'Enviar mensaje' }).click();

  const confirmar = page.getByRole('alertdialog', { name: '¿Registrar el pago?' });
  await expect(confirmar).toBeVisible();
  const fila = (nombre: string) => confirmar.locator('dl > div').filter({ hasText: nombre }).locator('dd');
  await expect(fila('Monto')).toHaveText('$123.456');
  await expect(fila('Observación')).toHaveText('transferencia');
  // Nada se registra hasta confirmarlo.
  const pagosDe = async () => ((await leer(page.request, aprobada.id)).pagos ?? []) as { monto: number; observacion: string | null }[];
  expect(await pagosDe()).toEqual([]);
  await confirmar.getByRole('button', { name: 'Registrar pago', exact: true }).click();

  await expect(page.getByTestId('conversacion')).toContainText('Listo. Pago de $123.456');
  expect((await pagosDe()).map((p) => [p.monto, p.observacion])).toEqual([[123456, 'transferencia']]);
});
