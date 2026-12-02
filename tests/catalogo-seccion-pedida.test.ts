import { describe, expect, it } from 'vitest';
import { SECCIONES_ADMINISTRACION, seccionPedida } from '../src/app/catalogo/seccion-pedida';
import { SECCIONES } from '../src/app/catalogo/secciones';

// `/catalogo?seccion=`: quien no administra solo ve «Consultar» y «Agregar producto», también si escribe la URL
// (la app hace lo mismo en PantallaSeccionCatalogo; matriz de paridad, fila K-30).
describe('sección del catálogo pedida por URL', () => {
  it('las secciones de administración son todas menos «Consultar» y «Agregar producto»', () => {
    const libres = SECCIONES.filter((s) => !SECCIONES_ADMINISTRACION.has(s.id)).map((s) => s.id);
    expect(libres).toEqual(['consultar', 'agregar']);
  });

  it('«Modelos» pedida sin permiso muestra la consulta', () => {
    expect(seccionPedida('modelos', false)).toBe('consultar');
    expect(seccionPedida('modelos', true)).toBe('modelos');
  });

  it.each(['importar', 'manuales', 'configuracion'])('«%s» es solo de quien administra', (s) => {
    expect(seccionPedida(s, false)).toBe('consultar');
    expect(seccionPedida(s, true)).toBe(s);
  });

  it('«Agregar producto» queda para todas las cuentas; lo desconocido o vacío, en la consulta', () => {
    expect(seccionPedida('agregar', false)).toBe('agregar');
    expect(seccionPedida('otra', true)).toBe('consultar');
    expect(seccionPedida(undefined, true)).toBe('consultar');
    expect(seccionPedida(['modelos'], true)).toBe('consultar');
  });
});
