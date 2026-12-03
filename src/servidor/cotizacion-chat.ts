import type { z } from 'zod';
import type { cotizacionSchema } from '../asistente/esquemas';
import { porcentajeEscrito } from '../asistente/montos';
import type { SolicitudItem } from '../catalogo/tipos';
import { RANGO_MARGEN } from '../negocio/limites';
import { type Cotizacion, nombreFabrica, puedeAnular } from '../negocio/estado';
import { margenValido, pesos, porcentaje } from '../negocio/precios';
import type { ResultadoOperacionChat, AccionPropuesta } from './operacion-chat';

// La cotización como documento, pedida en el chat general (`gestionar_cotizacion`): emitir, duplicar, eliminar, anular,
// desaprobar, regenerar un PDF, reordenar ítems y fijar la ganancia. Igual que las acciones después de aprobar, se
// arma la acción exacta de /api/accion y la persona la confirma; emitir abre el mismo diálogo de la pantalla.

type EntradaCotizacion = z.infer<typeof cotizacionSchema>;

const titulo = (q: Cotizacion) => (q.numero !== null ? `la cotización N° ${q.numero}` : 'este borrador');
const mayuscula = (s: string) => `${s[0].toUpperCase()}${s.slice(1)}`;

/**
 * `gestionar_cotizacion` del chat. `admin`: la cuenta puede regenerar PDF (como en la pantalla). `describir` nombra un
 * ítem como en el resto del chat. `textos` (null en un doble de prueba): el porcentaje de ganancia tiene que estar ahí.
 */
export function proponerCotizacionPorChat(
  q: Cotizacion,
  entrada: EntradaCotizacion,
  textos: string[] | null,
  { admin, describir }: { admin: boolean; describir: (s: SolicitudItem) => string },
): ResultadoOperacionChat {
  const proponer = (p: AccionPropuesta, ...avisos: string[]): ResultadoOperacionChat => ({
    texto: [`${p.mensaje} Confírmalo para hacerlo.`, ...avisos].join('\n\n'),
    propuesta: p,
  });
  const borrador = q.estado === 'borrador';
  const enBorrador = (que: string) => ({
    texto:
      q.estado === 'emitida'
        ? `${mayuscula(titulo(q))} ya está emitida: para ${que}, primero pide un cambio y se abre una revisión.`
        : `${mayuscula(titulo(q))} está ${q.estado} y ya no admite ${que}.`,
  });

  switch (entrada.accion) {
    case 'emitir':
      if (!borrador) return { texto: `${mayuscula(titulo(q))} ya está ${q.estado}.` };
      if (!q.montos.lineas.length) return { texto: 'Todavía no hay productos que emitir.' };
      if (q.incompletos.length)
        return {
          texto: `Faltan datos en ${q.incompletos.length === 1 ? 'un producto' : `${q.incompletos.length} productos`}: complétalos antes de emitir.`,
        };
      // La interfaz abre el diálogo de emisión de la pantalla (total, medidas, número): esa es la confirmación.
      return {
        texto: `Abro la emisión: revisa el total (${pesos(q.montos.total)} con IVA) y las medidas antes de emitir.`,
        propuesta: {
          accion: { tipo: 'emitir' },
          titulo: '¿Emitir la cotización?',
          mensaje: `Se emite ${titulo(q)} por ${pesos(q.montos.total)} con IVA y se genera su PDF.`,
          detalles: [],
          aceptar: 'Emitir y generar PDF',
        },
      };
    case 'duplicar':
      return proponer({
        accion: { tipo: 'duplicar' },
        sinVersion: true,
        titulo: '¿Duplicar la cotización?',
        mensaje: `Se crea un borrador nuevo con los productos y el cliente de ${titulo(q)}.`,
        detalles: [],
        aceptar: 'Duplicar',
      });
    case 'eliminar':
      if (!borrador) return { texto: `${mayuscula(titulo(q))} está ${q.estado}: solo un borrador se elimina; una emitida o aprobada se anula.` };
      return proponer({
        accion: { tipo: 'eliminar' },
        titulo: 'Eliminar borrador',
        mensaje: `${mayuscula(titulo(q))}${q.cliente.nombre ? ` de ${q.cliente.nombre}` : ''} pasa a la papelera; se restaura desde Historial → Papelera.`,
        detalles: [],
        aceptar: 'Eliminar borrador',
        peligro: true,
      });
    case 'anular': {
      const anulable = puedeAnular(q);
      if (!anulable.ok) return { texto: anulable.motivo };
      const motivo = entrada.texto?.trim().slice(0, 300) || null;
      return proponer({
        accion: { tipo: 'anular', ...(motivo ? { motivo } : {}) },
        titulo: `¿Anular ${titulo(q)}?`,
        mensaje: `${mayuscula(titulo(q))} queda anulada y ya no se puede modificar.`,
        detalles: [
          ...(motivo ? [{ etiqueta: 'Motivo', valor: motivo }] : []),
          ...(anulable.pagado ? [{ etiqueta: 'Pagado', valor: `${pesos(anulable.pagado)} (anular no lo devuelve)` }] : []),
        ],
        aceptar: 'Anular cotización',
        peligro: true,
      });
    }
    case 'desaprobar':
      if (q.estado !== 'aprobada') return { texto: `${mayuscula(titulo(q))} no está aprobada.` };
      return proponer({
        accion: { tipo: 'desaprobar' },
        titulo: '¿Deshacer la aprobación?',
        mensaje: `${mayuscula(titulo(q))} vuelve a quedar emitida, sin aprobar. Solo se puede mientras no haya pagos, nota de pedido ni factura.`,
        detalles: [],
        aceptar: 'Deshacer aprobación',
        peligro: true,
      });
    case 'regenerar_pdf': {
      if (!admin) return { texto: 'Regenerar un PDF es de cuentas administradoras.' };
      const documento = entrada.documento ?? 'cotizacion';
      if (documento === 'cotizacion' && q.estado === 'borrador') return { texto: 'Este borrador todavía no tiene PDF: emítelo.' };
      const fabrica = entrada.fabrica ?? null;
      if (documento === 'nota') {
        if (!q.notas.length) return { texto: `${mayuscula(titulo(q))} no tiene nota de pedido.` };
        if (!fabrica && q.notas.length > 1) return { texto: '¿La nota de qué fábrica? Panguipulli o Santiago.' };
      }
      const deFabrica = documento === 'nota' && (fabrica ?? q.notas[0]?.fabrica);
      return proponer({
        accion: { tipo: 'regenerar_pdf', documento, ...(documento === 'nota' && fabrica ? { fabrica } : {}) },
        titulo: '¿Regenerar el PDF?',
        mensaje: `Se vuelve a generar el PDF de ${documento === 'nota' ? `la nota de pedido${deFabrica ? ` de ${nombreFabrica[deFabrica]}` : ''}` : titulo(q)}.`,
        detalles: [],
        aceptar: 'Regenerar PDF',
      });
    }
    case 'reordenar': {
      if (!borrador) return enBorrador('mover ítems');
      const total = q.solicitudes.length;
      const { indice, hasta } = entrada;
      if (indice == null || hasta == null || indice >= total || hasta >= total)
        return { texto: '¿Qué ítem quieres mover y a qué posición? Por ejemplo, «pon la Molco primero».' };
      if (indice === hasta) return { texto: 'Ese ítem ya está en esa posición.' };
      return proponer({
        accion: { tipo: 'reordenar', desde: indice, hasta },
        titulo: '¿Mover el ítem?',
        mensaje: `${describir(q.solicitudes[indice])} pasa de la posición ${indice + 1} a la ${hasta + 1}.`,
        detalles: [],
        aceptar: 'Mover',
      });
    }
    case 'ganancia': {
      if (!borrador) return enBorrador('cambiar la ganancia');
      const indices = [...new Set(entrada.indices ?? [])];
      if (indices.some((i) => i >= q.solicitudes.length))
        return { texto: '¿A qué producto? No encontré ese ítem en la cotización.' };
      let margen: number | null = null;
      if (!entrada.restaurar) {
        if (entrada.porcentaje == null)
          return { texto: '¿Qué ganancia? Escríbela en porcentaje, por ejemplo «ponle 40 % de ganancia a la Molco».' };
        const escrito = porcentajeEscrito(entrada.porcentaje, textos);
        if (escrito === null)
          return { texto: 'No encontré escrita la ganancia. Escríbela en porcentaje, por ejemplo «40 % de ganancia».' };
        margen = Math.round(escrito * 100) / 10000;
        if (!margenValido(margen))
          return { texto: `La ganancia debe estar entre ${RANGO_MARGEN}, con hasta dos decimales.` };
      }
      const texto = margen === null ? 'la ganancia normal (la de su categoría o su precio fijo)' : `${porcentaje(margen * 100)} de ganancia`;
      if (!indices.length)
        return proponer({
          accion: { tipo: 'editar', margenCotizacion: margen },
          titulo: '¿Cambiar la ganancia de la cotización?',
          mensaje: `Toda la cotización pasa a ${texto}; las líneas con ganancia propia la conservan.`,
          detalles: [],
          aceptar: 'Cambiar ganancia',
        });
      return proponer({
        accion: { tipo: 'editar', items: indices.map((indice) => ({ indice, cambios: { margen } })) },
        titulo: '¿Cambiar la ganancia?',
        mensaje: `${indices.length === 1 ? 'El ítem' : 'Los ítems'} ${indices.map((i) => `${i + 1} (${describir(q.solicitudes[i])})`).join(', ')} ${indices.length === 1 ? 'pasa' : 'pasan'} a ${texto}.`,
        detalles: [],
        aceptar: 'Cambiar ganancia',
      });
    }
  }
}
