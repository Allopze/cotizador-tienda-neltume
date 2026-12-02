import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { clienteVacio } from '../src/catalogo/tipos';
import type { ResumenCotizacion } from '../src/negocio/estado';
import { FilaHistorial } from '../src/app/historial/fila-historial';

// Cada fila del historial con PDF ofrece «Ver PDF», como la app (PantallaHistorial.kt; matriz de paridad, fila H-15).

function resumen(cambios: Partial<ResumenCotizacion> = {}): ResumenCotizacion {
  return {
    id: 'q1',
    numero: 1042,
    estado: 'emitida',
    cliente: { ...clienteVacio(), nombre: 'Constructora Sur', comuna: 'Valdivia' },
    subtotal: 100_000,
    descuento: 0,
    descuentoMonto: 0,
    flete: 0,
    neto: 100_000,
    iva: 19_000,
    total: 119_000,
    items: 1,
    pendientes: 0,
    productos: '1 × MOLCO',
    creada: '2026-11-30T12:00:00.000Z',
    actualizada: '2026-11-30T12:00:00.000Z',
    fecha: '2026-11-30T12:00:00.000Z',
    fechaEmision: '2026-11-30T12:00:00.000Z',
    vence: '2026-12-15',
    vencida: false,
    origen: null,
    reemplazadaPor: null,
    pdf: 'cotizacion-1042.pdf',
    creadaPor: null,
    emitidaPor: null,
    aprobadaPor: null,
    anuladaPor: null,
    fechaAnulacion: null,
    notas: [],
    ...cambios,
  };
}

const fila = (q: ResumenCotizacion) =>
  renderToStaticMarkup(createElement(FilaHistorial, { q, actual: false, duplicar: () => {}, duplicando: null }));

describe('«Ver PDF» en el historial', () => {
  it('abre el PDF de la cotización en una pestaña nueva', () => {
    const html = fila(resumen());
    expect(html).toContain('href="/api/documento/cotizacion-1042.pdf?ver=1"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener"');
    expect(html).toContain('aria-label="Ver PDF de la cotización N° 1042 de Constructora Sur en una pestaña nueva"');
    expect(html).toMatch(/>Ver PDF </);
    // «Duplicar» sigue en la fila.
    expect(html).toContain('aria-label="Duplicar cotización N° 1042 de Constructora Sur"');
  });

  it('codifica el nombre del archivo en la URL', () => {
    expect(fila(resumen({ pdf: 'cotización 1042.pdf' }))).toContain(
      'href="/api/documento/cotizaci%C3%B3n%201042.pdf?ver=1"',
    );
  });

  it('sin PDF (un borrador) no se ofrece', () => {
    const html = fila(resumen({ estado: 'borrador', numero: null, pdf: null }));
    expect(html).not.toContain('Ver PDF');
    expect(html).not.toContain('/api/documento/');
    expect(html).toContain('Duplicar');
  });
});
