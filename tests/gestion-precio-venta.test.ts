import { describe, expect, it } from 'vitest';
import { campos, cambiosDe, gananciaTexto } from '../src/app/gestion-manuales';
import type { ProductoAdministrable } from '../src/app/contrato';

const lican: ProductoAdministrable = {
  codigo: 'IA-LICAN',
  modelo: 'LICAN',
  familia: 'PUERTA',
  tipo: null,
  madera: 'LENGA',
  medida: '0,80 A 0,85',
  anchoMin: 0.8,
  anchoMax: 0.85,
  largo: 2,
  precioNeto: 18200,
  precioVenta: 36400,
  unitario: 36400,
  descripcion: 'LICAN LENGA 0,80 A 0,85 MT X 2 MT',
  filaOrigen: 0,
  fuente: 'manual',
  creada: null,
  creadaPor: null,
  actualizada: null,
};

describe('precio de venta en el editor de Gestionar catálogo', () => {
  it('lo muestra en el formulario y solo lo envía si cambia', () => {
    const c = campos(lican);
    expect(c.venta).toBe('36400');
    expect(cambiosDe(lican, c).cambios).toEqual({});
    expect(cambiosDe(lican, { ...c, venta: '40.000' }).cambios).toEqual({ precioVenta: 40000 });
  });

  it('vacío lo quita; un producto sin precio fijo no envía nada', () => {
    expect(cambiosDe(lican, { ...campos(lican), venta: '' }).cambios).toEqual({ precioVenta: null });
    const sinFijo = { ...lican, precioVenta: null };
    expect(campos(sinFijo).venta).toBe('');
    expect(cambiosDe(sinFijo, campos(sinFijo)).cambios).toEqual({});
  });

  it('un precio que no es un monto entero es un error del campo', () => {
    const { cambios, errores } = cambiosDe(lican, { ...campos(lican), venta: '36.400,50' });
    expect(cambios).toEqual({});
    expect(errores.venta).toContain('pesos enteros');
  });

  it('la ganancia que deja, como en la cotización', () => {
    expect(gananciaTexto(36400, 18200)).toBe('100 %');
    expect(gananciaTexto(40000, 18200)).toBe('119,78 %');
  });
});
