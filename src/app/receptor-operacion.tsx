'use client';
import type { Cotizacion, Fabrica, NotaPedido } from '@/negocio/estado';
import { exigeReceptor, faltantesReceptor, NO_INFORMADO } from '@/negocio/receptor';
import type { OpcionesConfirmacion } from './dialogo';
import type { LineaReparto } from './dialogos-cotizacion';

type Asignacion = { indice: number; fabrica: Fabrica | null };

/** «Quien recibe: Ana Pérez» bajo la nota de Panguipulli; «No informado» en una generada antes de pedirlo. */
export function QuienRecibeNota({ nota }: { nota: NotaPedido }) {
  if (!exigeReceptor(nota.fabrica)) return null;
  return <span className="workflow-recibe">Quien recibe: {nota.despacho.recibeNombre || NO_INFORMADO}</span>;
}

/** Lo que falta de quien recibe si el reparto deja ítems en Panguipulli; vacío si no hace falta o está completo. */
function faltaReceptorEnReparto(actual: Pick<Cotizacion, 'despacho'>, lineas: Asignacion[], asignaciones: Asignacion[]) {
  const fabricas = new Map(lineas.map((l) => [l.indice, l.fabrica]));
  for (const a of asignaciones) fabricas.set(a.indice, a.fabrica);
  return [...fabricas.values()].some(exigeReceptor) ? faltantesReceptor(actual.despacho) : '';
}

/** Abre Despacho y lleva el foco al primer campo de «Datos de quien recibe» (ya montado tras guardar el reparto). */
function irAReceptor() {
  const detalles = document.getElementById('despacho-details') as HTMLDetailsElement | null;
  if (!detalles) return;
  detalles.open = true;
  setTimeout(() => {
    const titulo = document.getElementById('receptor-despacho-titulo');
    titulo?.scrollIntoView({ block: 'center' });
    titulo?.parentElement?.querySelector<HTMLButtonElement>('button')?.focus();
  }, 0);
}

type Flujo = (accion: Record<string, unknown>) => Promise<boolean>;

/**
 * «Generar nota de pedido»: elige el reparto y genera las notas. Si alguna va a Panguipulli y faltan los datos de quien
 * recibe, el servidor la rechazaría: se guarda el reparto elegido (así la sección aparece en Despacho y no hay que
 * volver a elegirlo) y se ofrece ir a completarla.
 */
export async function generarNotasConReparto(
  actual: Pick<Cotizacion, 'despacho'>,
  lineas: LineaReparto[],
  pedirReparto: (datos: { lineas: LineaReparto[]; generar: boolean }) => Promise<{ asignaciones: Asignacion[] } | null>,
  flujo: Flujo,
  confirmar: (opciones: OpcionesConfirmacion) => Promise<boolean>,
) {
  const r = await pedirReparto({ lineas, generar: true });
  if (!r) return;
  const { asignaciones } = r;
  const falta = faltaReceptorEnReparto(actual, lineas, asignaciones);
  if (!falta) return void (await flujo({ tipo: 'generar_nota', ...(asignaciones.length ? { asignaciones } : {}) }));
  if (asignaciones.length && !(await flujo({ tipo: 'asignar_fabricas', asignaciones }))) return;
  const ir = await confirmar({
    titulo: 'Faltan los datos de quien recibe',
    mensaje: <p>Para generar la nota de pedido de Panguipulli completa en Despacho los datos de quien recibe: falta {falta}.</p>,
    aceptar: 'Ir a Despacho',
    eyebrow: 'NOTA DE PEDIDO',
  });
  if (ir) irAReceptor();
}
