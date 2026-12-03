import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { vi } from 'vitest';
import { clienteVacio, type Catalogo, type Producto, type SolicitudItem } from '../src/catalogo/tipos';
import type { Cotizacion, Fabrica } from '../src/negocio/estado';
import { Almacen, cerrarAlmacen } from '../src/servidor/almacen';
import { Servicio } from '../src/servidor/servicio';
import { conReceptor } from './receptor-prueba';

// Pedidos de prueba para Despachos: cotizaciones aprobadas con anticipo y nota de pedido, armadas con el servicio
// real (el PDF se simula en cada archivo de prueba con vi.mock). «Hoy» es el 2 de diciembre de 2026 en Chile.

export const HOY = '2026-12-02';
export const AHORA = '2026-12-02T15:00:00.000Z';
export const APROBACION = '2026-11-25T15:00:00.000Z';

const producto = (codigo: string, modelo: string): Producto => ({
  codigo,
  modelo,
  familia: 'PUERTA',
  tipo: 'PUERTA PANEL',
  madera: 'PINO OREGON',
  medida: '0,80 A 0,85',
  anchoMin: 0.8,
  anchoMax: 0.85,
  largo: 2,
  precioNeto: 100_000,
  descripcion: `${modelo} PINO OREGON 0,80 A 0,85 MT X 2 MT`,
  filaOrigen: 4,
});
const catalogo: Catalogo = {
  fuente: 'test',
  sha256: 'test',
  fecha: '2026-01-01',
  productos: [producto('MOL-O-3-A', 'MOLCO'), producto('LLAI-O-3-A', 'LLAIMA')],
};
const item = (modelo: string): SolicitudItem => ({
  modelo,
  madera: 'PINO OREGON',
  ancho: 0.82,
  alto: 2,
  medida: null,
  cantidad: 2,
  tipoMedida: 'hoja',
});

const dirs: string[] = [];
export async function limpiar() {
  vi.useRealTimers();
  for (const dir of dirs.splice(0)) {
    cerrarAlmacen(join(dir, 'cotizador.sqlite'));
    await rm(dir, { recursive: true, force: true });
  }
}

export interface OpcionesPedido {
  cliente?: string;
  rut?: string;
  /** Una fábrica (una nota) o las dos (dos notas, una por ítem). */
  fabricas?: Fabrica[];
}

/** Instalación con su almacén; `almacen` y `dir` permiten pasarla a la ruta. */
export async function preparar(opciones: { dir?: string; admin?: boolean } = {}) {
  const dir = opciones.dir ?? (await mkdtemp(join(tmpdir(), 'neltume-despachos-')));
  if (!opciones.dir) dirs.push(dir);
  vi.setSystemTime(AHORA);
  const almacen = opciones.dir ? new Almacen() : new Almacen(dir);
  let respuesta: { cliente: string; rut: string | null; items: SolicitudItem[] } = { cliente: 'Ana Soto', rut: null, items: [] };
  const llm = {
    interpretar: vi.fn(async () => ({
      name: 'actualizar_cotizacion',
      input: { items: respuesta.items, cliente: { ...clienteVacio(), nombre: respuesta.cliente, rut: respuesta.rut } },
    })),
  };
  const servicio = new Servicio(catalogo, llm, almacen, { nombre: 'Paula', email: 'paula@neltume.cl', admin: opciones.admin ?? true });
  const ejecutar = async (q: Cotizacion, accion: Record<string, unknown>) =>
    (await servicio.ejecutar({ ...conReceptor(accion), id: q.id, actualizada: q.actualizada } as never)).cotizacion;

  /** Cotización emitida (sin aprobar). */
  const emitida = async (o: OpcionesPedido = {}) => {
    const fabricas = o.fabricas ?? ['panguipulli'];
    respuesta = { cliente: o.cliente ?? 'Ana Soto', rut: o.rut ?? null, items: fabricas.map((_, i) => item(i ? 'LLAIMA' : 'MOLCO')) };
    const q = (await servicio.ejecutar({ tipo: 'chat', mensaje: 'cotiza' })).cotizacion;
    return ejecutar(q, { tipo: 'emitir' });
  };
  /** Aprobada el 25 de noviembre con el anticipo pagado hoy, sin nota. */
  const aprobada = async (o: OpcionesPedido = {}) => {
    vi.setSystemTime(APROBACION);
    const q = await ejecutar(await emitida(o), { tipo: 'aprobar' });
    vi.setSystemTime(AHORA);
    return ejecutar(q, { tipo: 'pago', monto: Math.ceil(q.montos.total / 2) });
  };
  /** Pedido: aprobada con anticipo y su nota (o sus dos notas). */
  const pedido = async (o: OpcionesPedido = {}) => {
    const fabricas = o.fabricas ?? ['panguipulli'];
    const q = await aprobada(o);
    return ejecutar(
      q,
      fabricas.length > 1
        ? { tipo: 'generar_nota', asignaciones: fabricas.map((fabrica, indice) => ({ indice, fabrica })) }
        : { tipo: 'generar_nota', fabrica: fabricas[0] },
    );
  };
  /** Del pedido a «Lista para despacho» (saldo pagado y producción terminada en todas sus notas). */
  const lista = async (q: Cotizacion) => {
    q = await ejecutar(q, { tipo: 'pago', monto: q.montos.total - (q.pagos ?? []).reduce((s, p) => s + p.monto, 0) });
    q = await ejecutar(q, { tipo: 'operacion', paso: 'iniciar_produccion' });
    q = await ejecutar(q, { tipo: 'operacion', paso: 'produccion_terminada' });
    return ejecutar(q, { tipo: 'operacion', paso: 'lista_despacho' });
  };
  /** Cambia la cotización guardada sin pasar por las acciones (para armar casos del listado). */
  const cambiar = (q: Cotizacion, fn: (q: Cotizacion) => void) =>
    almacen.transaccion((u) => {
      const actual = u.obtener(q.id)!;
      fn(actual);
      u.guardar(actual);
      return actual;
    });
  const eventos = (q: Cotizacion) => almacen.eventos(q.id);
  return { dir, almacen, servicio, ejecutar, emitida, aprobada, pedido, lista, cambiar, eventos, leer: (q: Cotizacion) => almacen.obtener(q.id)! };
}
