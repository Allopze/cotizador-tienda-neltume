import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { leerPesos } from '../src/negocio/cifras';
import { pesos } from '../src/negocio/precios';
import { PagoOperacion, montoSaldoCompleto } from '../src/app/pago-operacion';

// Formulario de pago del seguimiento: «Saldo completo» llena el monto con lo pendiente, como en la app
// (Seguimiento.kt; matriz de paridad, fila O-24). El pago se sigue validando al registrarlo y en el servidor.

const formulario = (saldo: number, ocupado = false) =>
  renderToStaticMarkup(
    createElement(PagoOperacion, {
      saldo,
      ocupado,
      rangoFecha: { min: '2026-11-01', max: '2026-12-02' },
      explicarFecha: () => {},
      flujo: async () => true,
    }),
  );

describe('«Saldo completo» en el formulario de pago', () => {
  it('está junto al monto, como botón que no envía el formulario', () => {
    const html = formulario(1_234_567);
    expect(html).toContain(`<label for="monto-recibido">Monto recibido (máx. ${pesos(1_234_567)})</label>`);
    expect(html).toMatch(/<button type="button" class="link [^"]*">Saldo completo<\/button>/);
    expect(html).toContain('id="monto-recibido"');
    // El campo y «Registrar pago» siguen igual.
    expect(html).toContain('>Registrar pago</button>');
  });

  it('se desactiva mientras hay una acción en curso', () => {
    expect(formulario(50_000, true)).toMatch(/<button type="button" class="link [^"]*" disabled="">Saldo completo/);
  });

  it.each([1, 999, 1_000, 59_500, 1_234_567, 98_765_432])('el monto que escribe con %i se lee como el saldo exacto', (saldo) => {
    expect(leerPesos(montoSaldoCompleto(saldo))).toBe(saldo);
  });

  it('escribe el saldo con separador de miles, como al salir del campo', () => {
    expect(montoSaldoCompleto(1_234_567)).toBe('1.234.567');
  });
});
