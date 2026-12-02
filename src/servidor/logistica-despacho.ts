import { diaMesAnio } from '../negocio/despachos';
import type { Despacho } from '../negocio/estado';
import { fechaLocal } from '../negocio/vigencia';
import type { Accion, Resultado } from './acciones';
import { aplicarDespacho, limpiarTexto, marca } from './edicion';
import { ErrorConflicto, ErrorUsuario } from './errores';
import type { ContextoOperacion } from './operacion';

// Despachos: fecha programada, guía y seguimiento del despacho de un pedido (acción `logistica_despacho`). Se anotan
// mientras el pedido tenga una nota vigente y no esté completado, también después de despachar; la dirección, el
// transporte y lo demás siguen siendo de la acción `despacho`.

type CampoLogistica = 'fechaProgramada' | 'guia' | 'seguimiento';
const CAMPOS: readonly (readonly [CampoLogistica, string])[] = [
  ['fechaProgramada', 'Fecha programada'],
  ['guia', 'Guía'],
  ['seguimiento', 'Seguimiento'],
];

/** El mismo día un año después («2027-12-02»); un 29 de febrero queda como tope de texto, igual de válido. */
const unAnioDespues = (dia: string) => `${Number(dia.slice(0, 4)) + 1}${dia.slice(4)}`;

/** Valor nuevo de cada campo que vino en la acción (null lo borra); los que no vinieron no cambian. */
function cambiosPedidos(accion: Extract<Accion, { tipo: 'logistica_despacho' }>) {
  const cambios: Partial<Record<CampoLogistica, string | null>> = {};
  if (accion.fechaProgramada !== undefined) {
    const fecha = accion.fechaProgramada || null;
    if (fecha && fecha > unAnioDespues(fechaLocal(new Date())))
      throw new ErrorUsuario('La fecha programada no puede ser más de un año después de hoy.');
    cambios.fechaProgramada = fecha;
  }
  if (accion.guia !== undefined) cambios.guia = limpiarTexto(accion.guia, 30);
  if (accion.seguimiento !== undefined) cambios.seguimiento = limpiarTexto(accion.seguimiento, 60);
  return cambios;
}

const texto = (campo: CampoLogistica, valor: string | null | undefined) =>
  !valor ? '—' : campo === 'fechaProgramada' ? diaMesAnio(valor) : valor;

export async function actualizarLogistica(
  ctx: ContextoOperacion,
  accion: Extract<Accion, { tipo: 'logistica_despacho' }>,
): Promise<Resultado> {
  if (!ctx.admin) throw new ErrorUsuario('Esta acción requiere una cuenta administradora.', 'sin_permiso', 403);
  return ctx.almacen.transaccion((u): Resultado => {
    const q = ctx.obtener(u, accion.id);
    ctx.exigirAprobada(q);
    if (!q.notas.some((n) => !n.anulada))
      throw new ErrorConflicto('El pedido no tiene una nota de pedido vigente.', 'estado_invalido');
    if (q.estadoOperativo === 'completada')
      throw new ErrorConflicto('El pedido ya está completado y su despacho no se puede cambiar.', 'estado_invalido');
    ctx.verificarVersion(q, accion.actualizada);
    const cambios = cambiosPedidos(accion);
    // Sin despacho guardado, la base es uno vacío con el flete emitido (como al editarlo por primera vez).
    const despacho: Despacho = q.despacho ? { ...q.despacho } : aplicarDespacho(null, {}, q.flete).despacho;
    const detalle: string[] = [];
    for (const [campo, etiqueta] of CAMPOS) {
      if (!(campo in cambios)) continue;
      const antes = despacho[campo] ?? null;
      const despues = cambios[campo] ?? null;
      if (antes === despues) continue;
      detalle.push(`${etiqueta}: ${texto(campo, antes)} → ${texto(campo, despues)}`);
      // Vacío, sin la clave: el despacho de los pedidos que no usan la logística conserva su forma.
      if (despues) despacho[campo] = despues;
      else delete despacho[campo];
    }
    if (!detalle.length) return { cotizacion: q };
    q.despacho = despacho;
    q.actualizada = marca(q.actualizada);
    u.guardar(q);
    u.registrarEvento(q.id, 'logistica_despacho', ctx.autor, detalle.join(' · '));
    return { cotizacion: q };
  });
}
