import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { casosAccionSchema, evaluarResultado, resultadoDeSalida, type CasoAccion } from '../src/servidor/evaluar-accion';

const casos = casosAccionSchema.parse(JSON.parse(readFileSync('evals/acciones.json', 'utf8')));
const caso = (id: string): CasoAccion => casos.find((c) => c.id === id)!;
const evaluar = (id: string, salida: unknown, ahora?: Date) =>
  evaluarResultado(caso(id), resultadoDeSalida(caso(id), salida), ahora);

describe('evaluación de las acciones del chat', () => {
  it('los casos son válidos y sus ids únicos', () => {
    expect(new Set(casos.map((c) => c.id)).size).toBe(casos.length);
  });

  it('una lectura correcta no tiene errores; una equivocada, sí', () => {
    expect(evaluar('pago-lucas', { name: 'gestionar_operacion', input: { accion: 'registrar_pago', monto: 300000 } })).toEqual([]);
    expect(evaluar('pago-lucas', { name: 'gestionar_operacion', input: { accion: 'registrar_pago', monto: 30000 } })).not.toEqual([]);
    expect(evaluar('pago-lucas', { name: 'responder', input: { texto: '¿De cuánto?' } })[0]).toContain('herramienta');
    // El RUT se compara sin puntos: «12.345.678-5» y «12345678-5» son el mismo.
    expect(
      evaluar('despacho-receptor', {
        name: 'gestionar_operacion',
        input: {
          accion: 'despacho',
          despacho: { recibeNombre: 'Juan Pérez', recibeRut: '12.345.678-5', recibeTelefono: '+56 9 8765 4321', direccion: 'Camino a Coñaripe km 4' },
        },
      }),
    ).toEqual([]);
  });

  it('las fechas relativas se comparan con el día de la evaluación', () => {
    const ahora = new Date('2026-12-03T15:00:00Z');
    expect(
      evaluar('pago-ayer', { name: 'gestionar_operacion', input: { accion: 'registrar_pago', monto: 250000, fecha: '2026-12-02' } }, ahora),
    ).toEqual([]);
  });

  it('crear_producto mide la propuesta y un caso sin propuesta exige que no proponga', () => {
    const salida = {
      name: 'crear_producto',
      input: {
        modelo: 'Pucón', familia: 'PUERTA', madera: 'mara', tipo: null, medida: null, anchoMin: 0.7, anchoMax: 0.75, largo: 2.1,
        costo: { valor: 45000, iva: 'neto' }, venta: { valor: 90000, iva: 'neto' }, margen: null,
      },
    };
    expect(evaluar('prod-coloquial', salida)).toEqual([]);
    expect(evaluar('pago-mitad', { name: 'gestionar_operacion', input: { accion: 'registrar_pago', monto: 500000 } })).toEqual([]);
    expect(evaluar('pago-mitad', { name: 'responder', input: { texto: '¿De cuánto fue el pago?' } })).toEqual([]);
  });
});
