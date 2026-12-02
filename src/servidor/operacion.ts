import { diaMesAnio } from '../negocio/despachos';
import {
  anticipoMinimo,
  etapaProduccion,
  etiquetaEtapa,
  etiquetaOperativo,
  fabricaDeNota,
  nombreFabrica,
  numeroNota,
  operacionPorProduccion,
  retrocesoOperativo,
  sinTransportista,
  totalPagado,
  type Cotizacion,
  type Despacho,
} from '../negocio/estado';
import { ANTICIPO_TEXTO } from '../negocio/limites';
import { pesos } from '../negocio/precios';
import type { Accion, Resultado } from './acciones';
import { limpiarTexto, marca, type aplicarDespacho } from './edicion';
import { ErrorConflicto, ErrorUsuario } from './errores';
import type { ContextoFacturacion } from './facturacion';

// Pasos de la operación de una cotización aprobada (producción, despacho y cierre) y su retroceso, fuera de
// servicio.ts. Registrar el despacho fija la fecha de salida y puede anotar la guía y el seguimiento en el mismo
// evento; volver desde «Despachada» borra esa salida.

/** Lo que estas acciones usan del servicio, dentro de su transacción. */
export interface ContextoOperacion extends ContextoFacturacion {
  /** Cuenta administradora (sin sesión, como en pruebas y scripts, cuenta como tal). */
  admin: boolean;
  despachoEditado: (q: Cotizacion, cambios: Partial<Despacho>) => ReturnType<typeof aplicarDespacho>;
  estadoPorPagos: (q: Cotizacion) => void;
}

const SOLO_AL_DESPACHAR = 'La fecha, la guía y el seguimiento solo se indican al registrar el despacho.';

/** Guía o seguimiento del despacho: el texto limpio o, vacío, sin la clave (no cambia la forma del despacho). */
function conCampo(d: Despacho, campo: 'guia' | 'seguimiento', valor: string | null) {
  if (valor) d[campo] = valor;
  else delete d[campo];
}

export async function cambiarEstadoOperativo(
  ctx: ContextoOperacion,
  accion: Extract<Accion, { tipo: 'operacion' }>,
): Promise<Resultado> {
  return ctx.almacen.transaccion((u): Resultado => {
    const q = ctx.obtener(u, accion.id);
    ctx.exigirAprobada(q);
    ctx.verificarVersion(q, accion.actualizada);
    const pagado = totalPagado(q);
    const paso = accion.paso;
    const produccion = paso === 'iniciar_produccion' || paso === 'produccion_terminada';
    if (accion.fabrica && !produccion)
      throw new ErrorUsuario('Solo el inicio y el término de producción se registran por fábrica.');
    if (paso !== 'despachada' && (accion.fecha !== undefined || accion.guia !== undefined || accion.seguimiento !== undefined))
      throw new ErrorUsuario(SOLO_AL_DESPACHAR);
    // Cada fábrica inicia y termina su nota por separado; sin fábrica, el paso va a todas las que corresponda.
    const notas = q.notas.filter((n) => !n.anulada && (!accion.fabrica || n.fabrica === accion.fabrica));
    if (accion.fabrica && !notas.length)
      throw new ErrorConflicto(`La cotización no tiene una nota de pedido para ${nombreFabrica[accion.fabrica]}.`, 'estado_invalido');
    const etapa = paso === 'iniciar_produccion' ? 'pendiente' : 'en_produccion';
    let objetivo = produccion ? notas.filter((n) => etapaProduccion(n) === etapa) : [];
    // Un pedido «En producción» sin fechas por fábrica (datos de antes de llevarlas) termina en todas sus notas.
    if (paso === 'produccion_terminada' && q.estadoOperativo === 'en_produccion' && !objetivo.length && q.notas.every((n) => !n.inicioProduccion))
      objetivo = notas;
    const esPasoValido =
      (paso === 'iniciar_produccion' && (q.estadoOperativo === 'pedido_generado' || q.estadoOperativo === 'en_produccion') && objetivo.length > 0) ||
      (paso === 'produccion_terminada' && q.estadoOperativo === 'en_produccion' && objetivo.length > 0) ||
      (paso === 'lista_despacho' && q.estadoOperativo === 'pagada' && pagado >= q.montos.total) ||
      (paso === 'despachada' && q.estadoOperativo === 'lista_despacho') ||
      (paso === 'completada' && q.estadoOperativo === 'despachada');
    if (!esPasoValido) throw new ErrorConflicto('Esta acción no está disponible para el estado actual.', 'estado_invalido');
    // Anular un pago después de la nota puede dejar el pedido bajo el anticipo: la producción lo exige de nuevo.
    if (produccion && pagado < anticipoMinimo(q.montos.total))
      throw new ErrorConflicto(
        `La producción se habilita con al menos ${ANTICIPO_TEXTO} pagado (${pesos(anticipoMinimo(q.montos.total))}); hay ${pesos(pagado)} registrados.`,
        'estado_invalido',
      );
    const anterior = q.estadoOperativo!;
    let logistica = '';
    if (paso === 'despachada') {
      const editado = ctx.despachoEditado(q, accion.despacho ?? {});
      const despacho = editado.despacho;
      if (sinTransportista(despacho.transporte))
        throw new ErrorUsuario('Indica el transportista antes de registrar el despacho.');
      // La salida es un día entre la aprobación y hoy (hoy si no se eligió), como los pagos y las facturas.
      despacho.fechaSalida = ctx.fechaOperacion(q, u, accion.fecha, 'de salida');
      const guia = accion.guia === undefined ? undefined : limpiarTexto(accion.guia, 30);
      const seguimiento = accion.seguimiento === undefined ? undefined : limpiarTexto(accion.seguimiento, 60);
      if (guia !== undefined) conCampo(despacho, 'guia', guia);
      if (seguimiento !== undefined) conCampo(despacho, 'seguimiento', seguimiento);
      q.despacho = despacho;
      // Transportista y destino vigentes; dirección y entrega solo si este paso las cambió; la salida siempre, y la
      // guía y el seguimiento si vinieron en el paso.
      logistica = [
        '',
        `Transportista: ${despacho.transporte}`,
        `Destino: ${despacho.destino ?? 'sin indicar'}`,
        ...editado.cambiados.filter((c) => c.campo === 'direccion' || c.campo === 'entregaComprometida').map((c) => c.texto),
        `Salida: ${diaMesAnio(despacho.fechaSalida)}`,
        ...(guia ? [`Guía: ${guia}`] : []),
        ...(seguimiento ? [`Seguimiento: ${seguimiento}`] : []),
      ].join(' · ');
    }
    if (produccion) {
      const fecha = new Date().toISOString();
      for (const n of objetivo) {
        if (paso === 'produccion_terminada') n.inicioProduccion ??= fecha;
        n[paso === 'iniciar_produccion' ? 'inicioProduccion' : 'terminoProduccion'] = fecha;
      }
      q.estadoOperativo = operacionPorProduccion(q.notas, pagado, q.montos.total);
      // Con varias fábricas, la actividad dice cuál avanzó.
      if (q.notas.filter((n) => !n.anulada).length > 1)
        logistica = ` · ${objetivo.map((n) => `${fabricaDeNota(n)} (nota ${numeroNota(n)}): ${etiquetaEtapa[etapaProduccion(n)]}`).join(' · ')}`;
    } else
      q.estadoOperativo = ({
        lista_despacho: 'lista_despacho',
        despachada: 'despachada',
        completada: 'completada',
      } as const)[paso];
    q.actualizada = marca(q.actualizada);
    u.guardar(q);
    const evento: Record<typeof paso, 'produccion' | 'produccion_terminada' | 'lista_despacho' | 'despachada' | 'completada'> = {
      iniciar_produccion: 'produccion',
      produccion_terminada: 'produccion_terminada',
      lista_despacho: 'lista_despacho',
      despachada: 'despachada',
      completada: 'completada',
    };
    u.registrarEvento(
      q.id,
      evento[paso],
      ctx.autor,
      `${etiquetaOperativo[anterior]} → ${etiquetaOperativo[q.estadoOperativo]}${logistica}`,
    );
    return { cotizacion: q };
  });
}

/** Quitar la aprobación (sin nota, pagos ni factura) o volver al paso operativo anterior, con motivo. */
export async function retrocederOperacion(
  ctx: ContextoOperacion,
  accion: Extract<Accion, { tipo: 'desaprobar' | 'retroceder_operacion' }>,
): Promise<Resultado> {
  return ctx.almacen.transaccion((u): Resultado => {
    const q = ctx.obtener(u, accion.id);
    ctx.verificarVersion(q, accion.actualizada);
    ctx.exigirAprobada(q);
    let retroceso = '';
    if (accion.tipo === 'desaprobar') {
      if (q.notas.length || q.pagos?.length || q.facturacion?.estado === 'facturada') throw new ErrorConflicto('Solo puedes quitar la aprobación sin nota, pagos ni factura.', 'estado_invalido');
      q.estado = 'emitida'; q.estadoComercial = 'enviada'; q.aprobadaPor = null; delete q.fechaAprobacion;
    } else {
      if (!accion.motivo.trim()) throw new ErrorUsuario('Indica el motivo del retroceso.');
      const previo = retrocesoOperativo(q);
      if (!previo) throw new ErrorConflicto('No hay un paso operativo anterior disponible.', 'estado_invalido');
      // En fábrica se deshace el último inicio o término registrado, en la nota de esa fábrica.
      const nota = previo.nota && q.notas.find((n) => !n.anulada && (n.fabrica ?? null) === previo.nota!.fabrica);
      if (nota) nota[previo.nota!.campo] = null;
      // Volver desde «Despachada» deshace la salida: la fecha registrada se borra y la actividad la conserva.
      const salida = q.estadoOperativo === 'despachada' ? q.despacho?.fechaSalida : null;
      q.estadoOperativo = previo.destino;
      ctx.estadoPorPagos(q);
      // Con varias fábricas, la actividad dice en cuál se deshizo el paso.
      if (nota && q.notas.filter((n) => !n.anulada).length > 1) retroceso = ` · ${previo.desde} → ${previo.hasta}`;
      if (salida && q.despacho) {
        delete q.despacho.fechaSalida;
        retroceso += ` · Fecha de salida borrada (${diaMesAnio(salida)})`;
      }
    }
    q.actualizada = marca(q.actualizada); u.guardar(q);
    u.registrarEvento(q.id, 'modificada', ctx.autor, accion.tipo === 'desaprobar' ? 'Aprobación retirada' : `Paso operativo anterior: ${accion.motivo}${retroceso}`);
    return { cotizacion: q };
  });
}
