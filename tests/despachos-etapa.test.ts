import { describe, expect, it } from 'vitest';
import {
  clavePorEstado,
  diaMes,
  etapaDespacho,
  textoFacturacionFila,
  textoFacturada,
  textoNotaFila,
  textoSalida,
  type DatosEtapa,
  type NotaEtapa,
} from '../src/negocio/despachos';
import { etiquetaOperativo, type EstadoOperativo } from '../src/negocio/estado';
import { pesos } from '../src/negocio/precios';

// Etapa de Despachos: una tabla por estado operativo, con una y dos fábricas, anticipo y saldo, transportista y la
// fecha programada antes, igual y después de «hoy» (inyectado).

const HOY = '2026-12-02';
const AYER = '2026-12-01';
const MANANA = '2026-12-03';
const RECEPTOR = { razonSocial: 'Constructora Sur SpA', rut: '76.086.428-5', giro: 'Construcción', direccion: 'Av. 1', comuna: 'Temuco', correo: null };

const nota = (fabrica: NotaEtapa['fabrica'], numero: number, inicio: string | null = null, termino: string | null = null): NotaEtapa => ({
  numero,
  fabrica,
  anulada: false,
  inicioProduccion: inicio,
  terminoProduccion: termino,
});
const P = (inicio: string | null = null, termino: string | null = null) => nota('panguipulli', 577, inicio, termino);
const S = (inicio: string | null = null, termino: string | null = null) => nota('santiago', 59, inicio, termino);

const datos = (cambios: Partial<DatosEtapa> = {}): DatosEtapa => ({
  estadoOperativo: 'pedido_generado',
  notas: [P(), S()],
  total: 1_000_000,
  pagado: 500_000,
  despacho: { direccion: 'Los Robles 1', transporte: 'Starken', entregaComprometida: null, destino: 'Temuco', valor: 0 },
  facturacion: { estado: 'pendiente', documento: 'boleta', receptor: null },
  completada: null,
  ...cambios,
});
const conDespacho = (d: Partial<NonNullable<DatosEtapa['despacho']>>) => ({
  direccion: 'Los Robles 1',
  transporte: 'Starken',
  entregaComprometida: null,
  destino: 'Temuco',
  valor: 0,
  ...d,
});

type Caso = [nombre: string, entrada: Partial<DatosEtapa>, actual: number, linea: string];
const INICIO = '2026-11-28T12:00:00.000Z';
const TERMINO = '2026-11-30T12:00:00.000Z';

const casos: Caso[] = [
  // Producción
  ['anticipo bajo', { pagado: 200_000 }, 1, `Producción · Falta pagar el anticipo: ${pesos(300_000)}.`],
  ['dos fábricas sin iniciar', {}, 1, 'Producción · Falta que Panguipulli y Santiago inicien la producción.'],
  ['una fábrica sin iniciar', { notas: [S()] }, 1, 'Producción · Falta que Santiago inicie la producción.'],
  ['una en curso, otra sin iniciar', { estadoOperativo: 'en_produccion', notas: [P(), S(INICIO)] }, 1, 'Producción · Falta que Panguipulli inicie la producción.'],
  ['parcial: Santiago terminó', { estadoOperativo: 'en_produccion', notas: [P(), S(INICIO, TERMINO)] }, 1, 'Producción · Santiago terminó; falta Panguipulli.'],
  ['parcial: Panguipulli terminó', { estadoOperativo: 'en_produccion', notas: [P(INICIO, TERMINO), S(INICIO)] }, 1, 'Producción · Panguipulli terminó; falta Santiago.'],
  ['todas en curso', { estadoOperativo: 'en_produccion', notas: [P('2026-11-29T12:00:00.000Z'), S(INICIO)] }, 1, 'Producción · En producción en Panguipulli y Santiago desde el 28-11.'],
  ['una en curso', { estadoOperativo: 'en_produccion', notas: [P(INICIO)] }, 1, 'Producción · En producción en Panguipulli desde el 28-11.'],
  ['dato antiguo sin fechas', { estadoOperativo: 'en_produccion', notas: [nota(null, 12)] }, 1, 'Producción · En producción en la fábrica.'],
  ['nota anulada no cuenta', { notas: [P(), { ...S(), anulada: true }] }, 1, 'Producción · Falta que Panguipulli inicie la producción.'],
  // Lista para despacho
  ['saldo pendiente', { estadoOperativo: 'saldo_pendiente', notas: [P(INICIO, TERMINO), S(INICIO, TERMINO)] }, 2, `Lista para despacho · Falta pagar el saldo: ${pesos(500_000)}.`],
  ['pagada sin marcar', { estadoOperativo: 'pagada', pagado: 1_000_000, notas: [P(INICIO, TERMINO)] }, 2, 'Lista para despacho · Falta marcarlo listo para despacho.'],
  // Despachada
  ['lista sin transportista', { estadoOperativo: 'lista_despacho', pagado: 1_000_000, despacho: conDespacho({ transporte: null }) }, 3, 'Despachada · Falta indicar el transportista.'],
  ['lista con «Otro»', { estadoOperativo: 'lista_despacho', pagado: 1_000_000, despacho: conDespacho({ transporte: 'Otro', fechaProgramada: MANANA }) }, 3, 'Despachada · Falta indicar el transportista.'],
  ['lista sin fecha', { estadoOperativo: 'lista_despacho', pagado: 1_000_000 }, 3, 'Despachada · Falta programar la fecha de salida.'],
  ['lista con fecha futura', { estadoOperativo: 'lista_despacho', pagado: 1_000_000, despacho: conDespacho({ fechaProgramada: MANANA }) }, 3, 'Despachada · Sale el 03-12 por Starken.'],
  ['lista con fecha de hoy', { estadoOperativo: 'lista_despacho', pagado: 1_000_000, despacho: conDespacho({ fechaProgramada: HOY }) }, 3, 'Despachada · Sale el 02-12 por Starken.'],
  ['lista atrasada', { estadoOperativo: 'lista_despacho', pagado: 1_000_000, despacho: conDespacho({ fechaProgramada: AYER }) }, 3, 'Despachada · Atrasado: debía salir el 01-12.'],
  ['atrasada sin transportista', { estadoOperativo: 'lista_despacho', pagado: 1_000_000, despacho: conDespacho({ transporte: null, fechaProgramada: AYER }) }, 3, 'Despachada · Atrasado: debía salir el 01-12.'],
  // Completada
  ['despachada', { estadoOperativo: 'despachada', pagado: 1_000_000, despacho: conDespacho({ fechaSalida: '2026-12-02T12:00:00.000Z', guia: '123' }) }, 4, 'Completada · Salió el 02-12 por Starken. Falta confirmar la entrega.'],
  ['despachada antigua sin salida', { estadoOperativo: 'despachada', pagado: 1_000_000 }, 4, 'Completada · Salió por Starken. Falta confirmar la entrega.'],
  // Todo hecho
  ['completada', { estadoOperativo: 'completada', pagado: 1_000_000, completada: '2026-12-05T15:00:00.000Z' }, 5, 'Completada · Completada el 05-12.'],
  ['completada sin evento', { estadoOperativo: 'completada', pagado: 1_000_000 }, 5, 'Completada · Completada.'],
];

describe('etapaDespacho', () => {
  it.each(casos)('%s', (_nombre, entrada, actual, linea) => {
    const e = etapaDespacho(datos(entrada), HOY);
    expect(e.actual).toBe(actual);
    expect(`${e.etiqueta} · ${e.falta}`).toBe(linea);
    expect(e.pasos).toHaveLength(5);
    expect(e.pasos.slice(0, actual).every((p) => p === 'hecho')).toBe(true);
    if (actual < 5) {
      expect(e.pasos[actual]).toBe('actual');
      expect(e.pasos.slice(actual + 1).every((p) => p === 'pendiente')).toBe(true);
    }
    // La clave del filtro coincide con la del estado (la que usa el SQL), salvo «Producción» antes del estado.
    expect(e.clave).toBe(clavePorEstado[(entrada.estadoOperativo ?? 'pedido_generado') as EstadoOperativo]);
  });

  it('cubre todos los estados operativos con nota', () => {
    const cubiertos = new Set(casos.map(([, e]) => e.estadoOperativo ?? 'pedido_generado'));
    for (const estado of Object.keys(etiquetaOperativo) as EstadoOperativo[])
      if (estado !== 'sin_pedido' && estado !== 'anticipo_pagado') expect(cubiertos.has(estado)).toBe(true);
  });

  it('acción principal: pago, iniciar, terminar, lista, despacho y completar', () => {
    const accion = (e: Partial<DatosEtapa>) => etapaDespacho(datos(e), HOY).accion;
    expect(accion({ pagado: 0 })).toMatchObject({ paso: 'pago', etiqueta: 'Registrar pago', titulo: null });
    expect(accion({})).toEqual({
      paso: 'iniciar_produccion',
      fabrica: 'panguipulli',
      etiqueta: 'Iniciar producción en Panguipulli',
      titulo: '¿Iniciar producción en Panguipulli?',
      confirmacion: 'La nota de pedido N° 577 · Panguipulli pasa a «En producción»: queda registrado que el pedido entró a la fábrica de Panguipulli.',
    });
    expect(accion({ notas: [S()] })?.confirmacion).toBe('La operación pasa a «En producción»: queda registrado que el pedido entró a fábrica.');
    expect(accion({ estadoOperativo: 'en_produccion', notas: [P(INICIO), S(INICIO)] })).toMatchObject({
      paso: 'produccion_terminada',
      fabrica: 'panguipulli',
      etiqueta: 'Marcar producción terminada en Panguipulli',
      confirmacion: 'Queda registrado que Panguipulli terminó su parte. El pedido pasa a despacho cuando terminen todas las fábricas.',
    });
    expect(accion({ estadoOperativo: 'en_produccion', notas: [P(INICIO, TERMINO), S(INICIO)] })?.confirmacion).toBe(
      `Queda registrado que fábrica terminó el pedido; faltan ${pesos(500_000)} para poder despacharlo.`,
    );
    expect(accion({ estadoOperativo: 'en_produccion', pagado: 1_000_000, notas: [S(INICIO)] })?.confirmacion).toBe(
      'Queda registrado que fábrica terminó el pedido; ya está pagado y puede prepararse el despacho.',
    );
    expect(accion({ estadoOperativo: 'en_produccion', notas: [nota(null, 12)] })).toMatchObject({ paso: 'produccion_terminada', fabrica: null });
    expect(accion({ estadoOperativo: 'saldo_pendiente' })).toMatchObject({ paso: 'pago' });
    expect(accion({ estadoOperativo: 'pagada', pagado: 1_000_000 })).toMatchObject({ paso: 'lista_despacho', titulo: '¿Lista para despacho?' });
    expect(accion({ estadoOperativo: 'lista_despacho', pagado: 1_000_000 })?.confirmacion).toBe(
      'Queda registrada la salida con {transportista}; los datos de despacho ya no se podrán editar.',
    );
    expect(accion({ estadoOperativo: 'despachada', pagado: 1_000_000 })).toMatchObject({ paso: 'completada', etiqueta: 'Marcar como completada' });
    expect(accion({ estadoOperativo: 'completada', pagado: 1_000_000 })).toBeNull();
  });

  it('indicadores: atrasado, sin guía, por facturar y sin datos de facturación', () => {
    const ind = (e: Partial<DatosEtapa>) => etapaDespacho(datos(e), HOY).indicadores;
    expect(ind({})).toEqual([]);
    // Atrasado en cualquier paso antes de salir; hoy no es atraso.
    expect(ind({ despacho: conDespacho({ fechaProgramada: AYER }) })).toEqual(['atrasado']);
    expect(ind({ despacho: conDespacho({ fechaProgramada: HOY }) })).toEqual([]);
    expect(ind({ estadoOperativo: 'lista_despacho', despacho: conDespacho({ fechaProgramada: AYER, guia: '1' }) })).toEqual(['atrasado']);
    // Ya salió: no hay atraso aunque la fecha programada haya pasado.
    expect(ind({ estadoOperativo: 'despachada', despacho: conDespacho({ fechaProgramada: AYER, guia: '1' }) })).toEqual(['por_facturar']);
    expect(ind({ estadoOperativo: 'lista_despacho' })).toEqual(['sin_guia']);
    expect(ind({ estadoOperativo: 'pagada' })).toEqual([]);
    expect(ind({ estadoOperativo: 'despachada' })).toEqual(['sin_guia', 'por_facturar']);
    expect(ind({ estadoOperativo: 'completada', despacho: conDespacho({ guia: '9' }), facturacion: { estado: 'facturada', documento: 'boleta', receptor: null } })).toEqual([]);
    expect(ind({ facturacion: { estado: 'pendiente', documento: 'factura', receptor: null } })).toEqual(['sin_datos_facturacion']);
    expect(ind({ facturacion: { estado: 'pendiente', documento: 'factura', receptor: RECEPTOR } })).toEqual([]);
  });
});

describe('textos de la fila', () => {
  const f = { estado: 'pendiente' as const, documento: null, receptor: null, tipo: null, identificadorExterno: null };
  it('facturación', () => {
    expect(textoFacturacionFila(f)).toBe('Sin definir');
    expect(textoFacturacionFila({ ...f, documento: 'boleta' })).toBe('Boleta');
    expect(textoFacturacionFila({ ...f, documento: 'factura', receptor: RECEPTOR })).toBe('Factura · Constructora Sur SpA · 76.086.428-5');
    expect(textoFacturada(f)).toBeNull();
    expect(textoFacturada({ ...f, estado: 'facturada', identificadorExterno: '881' })).toBe('Facturada N° 881');
    expect(textoFacturada({ ...f, estado: 'facturada' })).toBe('Facturada');
  });
  it('salida, notas y fechas', () => {
    const d = { direccion: null, transporte: null, entregaComprometida: null, destino: null, valor: null, fechaProgramada: null, guia: null, seguimiento: null, fechaSalida: null };
    expect(textoSalida(d)).toBe('—');
    expect(textoSalida({ ...d, fechaProgramada: '2026-12-09' })).toBe('Sale 09-12-2026');
    expect(textoSalida({ ...d, fechaProgramada: '2026-12-09', fechaSalida: '2026-12-10T02:30:00.000Z' })).toBe('Salió 09-12-2026');
    expect(textoNotaFila({ numero: 577, fabrica: 'panguipulli' })).toBe('NP 577 · Panguipulli');
    expect(textoNotaFila({ numero: 12, fabrica: null })).toBe('NP 12');
    // Un instante se lee en hora de Chile: las 02:30 UTC del 10 son el 9 en Santiago.
    expect(diaMes('2026-12-10T02:30:00.000Z')).toBe('09-12');
  });
});
