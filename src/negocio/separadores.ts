// Separadores de la cotización: filas sin precio entre los ítems (un espacio en blanco, un título o una línea) que
// ordenan el detalle para el cliente. No son ítems: no tienen índice en `solicitudes`, así que los precios, las notas
// de pedido, las fábricas y la app de Android siguen contando solo productos. Cada separador guarda cuántos ítems
// quedan sobre él (`posicion`); varios en la misma posición se leen en el orden del arreglo.

export const TIPOS_SEPARADOR = ['espacio', 'titulo', 'linea'] as const;
export type TipoSeparador = (typeof TIPOS_SEPARADOR)[number];

export interface Separador {
  id: string;
  tipo: TipoSeparador;
  /** Ítems que quedan sobre el separador: 0 va antes del primero y `solicitudes.length`, después del último. */
  posicion: number;
  /** Texto del título; los otros tipos no llevan texto. */
  texto?: string | null;
}

/** Tope de separadores por cotización y largo de un título (cabe en una línea del PDF). */
export const MAX_SEPARADORES = 60;
export const LARGO_TITULO_SEPARADOR = 120;

export const NOMBRE_SEPARADOR: Record<TipoSeparador, string> = {
  espacio: 'Espacio en blanco',
  titulo: 'Título',
  linea: 'Línea',
};

/** Fila del detalle, en el orden en que se lee: un ítem (por su índice) o un separador. */
export type FilaDetalle = { tipo: 'item'; indice: number } | { tipo: 'separador'; separador: Separador };

/**
 * Deja los separadores listos para guardar o mostrar: posiciones enteras dentro de 0…`total` y ordenados por posición,
 * conservando el orden de los que comparten una. Un título vacío pasa a ser un espacio.
 */
export function normalizarSeparadores(separadores: readonly Separador[] | null | undefined, total: number): Separador[] {
  return (separadores ?? [])
    .map((s, orden) => ({
      s: {
        ...s,
        posicion: Math.min(Math.max(Math.round(Number.isFinite(s.posicion) ? s.posicion : total), 0), total),
        texto: s.tipo === 'titulo' ? (s.texto?.trim() || null) : null,
      },
      orden,
    }))
    .map(({ s, orden }) => ({ s: s.tipo === 'titulo' && !s.texto ? { ...s, tipo: 'espacio' as const } : s, orden }))
    .sort((a, b) => a.s.posicion - b.s.posicion || a.orden - b.orden)
    .map(({ s }) => s);
}

/** El detalle completo, ítems y separadores intercalados, en el orden del documento. */
export function filasDetalle(total: number, separadores: readonly Separador[] | null | undefined): FilaDetalle[] {
  const lista = normalizarSeparadores(separadores, total);
  const filas: FilaDetalle[] = [];
  let k = 0;
  for (let i = 0; i <= total; i++) {
    while (k < lista.length && lista[k].posicion === i) filas.push({ tipo: 'separador', separador: lista[k++] });
    if (i < total) filas.push({ tipo: 'item', indice: i });
  }
  return filas;
}

/** De las filas del detalle a separadores con posición: lo inverso de `filasDetalle`. */
function desdeFilas(filas: readonly FilaDetalle[]): Separador[] {
  const separadores: Separador[] = [];
  let items = 0;
  for (const f of filas) {
    if (f.tipo === 'item') items++;
    else separadores.push({ ...f.separador, posicion: items });
  }
  return separadores;
}

/**
 * Sube o baja un separador una fila: pasa por encima o por debajo del ítem o del separador vecino. Devuelve la misma
 * lista si ya está en el borde o no existe.
 */
export function moverSeparador(
  separadores: readonly Separador[],
  id: string,
  hacia: 'arriba' | 'abajo',
  total: number,
): Separador[] {
  const filas = filasDetalle(total, separadores);
  const i = filas.findIndex((f) => f.tipo === 'separador' && f.separador.id === id);
  const j = hacia === 'arriba' ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= filas.length) return [...separadores];
  [filas[i], filas[j]] = [filas[j], filas[i]];
  return desdeFilas(filas);
}

/**
 * Sube o baja un ítem una fila en el detalle. Si la fila vecina es un separador, el ítem pasa al otro lado del
 * separador (el separador baja o sube) y el orden de los ítems no cambia: `desde`/`hasta` dicen si además hay que
 * reordenar los ítems. Así «subir» el primer ítem bajo un título lo deja sobre el título, como se ve en pantalla.
 */
export function moverItemEnDetalle(
  separadores: readonly Separador[],
  indice: number,
  hacia: 'arriba' | 'abajo',
  total: number,
): { separadores: Separador[]; reordenar: { desde: number; hasta: number } | null } {
  const filas = filasDetalle(total, separadores);
  const i = filas.findIndex((f) => f.tipo === 'item' && f.indice === indice);
  const j = hacia === 'arriba' ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= filas.length) return { separadores: normalizarSeparadores(separadores, total), reordenar: null };
  const vecina = filas[j];
  if (vecina.tipo === 'separador') {
    [filas[i], filas[j]] = [filas[j], filas[i]];
    return { separadores: desdeFilas(filas), reordenar: null };
  }
  return { separadores: normalizarSeparadores(separadores, total), reordenar: { desde: indice, hasta: vecina.indice } };
}

/**
 * Posiciones después de mover un ítem de `desde` a `hasta` (como `reordenar`): los demás ítems siguen bajo el mismo
 * separador. El ítem que se mueve queda junto al ítem `hasta`, en su mismo tramo.
 */
export function separadoresTrasMover(
  separadores: readonly Separador[],
  desde: number,
  hasta: number,
  total: number,
): Separador[] {
  const lista = normalizarSeparadores(separadores, total);
  if (desde === hasta) return lista;
  return lista.map((s) => {
    if (desde < hasta && s.posicion > desde && s.posicion <= hasta) return { ...s, posicion: s.posicion - 1 };
    if (desde > hasta && s.posicion > hasta && s.posicion <= desde) return { ...s, posicion: s.posicion + 1 };
    return s;
  });
}

/** Ítem con identidad, para seguirlo cuando la lista cambia. */
interface ConId {
  id?: string;
}
/**
 * Dónde está un separador respecto de los ítems que lo rodean: los ids de los ítems de abajo (el más cercano primero)
 * y los de arriba (el más cercano primero). Con eso se ubica de nuevo aunque se quiten, dupliquen o agreguen ítems.
 */
export interface AnclaSeparador {
  abajo: string[];
  arriba: string[];
}
export function anclaEn(posicion: number, items: readonly ConId[]): AnclaSeparador {
  const ids = (lista: readonly ConId[]) => lista.flatMap((s) => (s.id ? [s.id] : []));
  return { abajo: ids(items.slice(posicion)), arriba: ids(items.slice(0, posicion)).reverse() };
}
/**
 * Posición en `items` de un separador anclado: sobre el primer ítem de abajo que siga en la lista; si no queda
 * ninguno, bajo el primero de arriba que siga; si tampoco, `respaldo` (dentro de la lista).
 */
export function posicionDeAncla(ancla: AnclaSeparador, items: readonly ConId[], respaldo: number): number {
  const indices = new Map(items.flatMap((s, i) => (s.id ? [[s.id, i] as const] : [])));
  for (const id of ancla.abajo) {
    const i = indices.get(id);
    if (i !== undefined) return i;
  }
  for (const id of ancla.arriba) {
    const i = indices.get(id);
    if (i !== undefined) return i + 1;
  }
  return Math.min(Math.max(respaldo, 0), items.length);
}

/** Un separador con su ancla, para ubicarlo cuando la lista de ítems quede lista (el chat la arma en varios pasos). */
export interface SeparadorAnclado {
  separador: Separador;
  ancla: AnclaSeparador;
}
export function ubicarAnclados(anclados: readonly SeparadorAnclado[], items: readonly ConId[]): Separador[] {
  return normalizarSeparadores(
    anclados.map(({ separador, ancla }) => ({ ...separador, posicion: posicionDeAncla(ancla, items, separador.posicion) })),
    items.length,
  );
}

/**
 * Reubica los separadores cuando la lista de ítems cambia (se quitan, se duplican, se agregan o se restauran ítems):
 * cada uno sigue sobre el ítem que tenía debajo. Una copia queda bajo su original y sobre el separador que seguía; un
 * ítem agregado al final queda bajo un título que estaba al final, esperando sus productos.
 */
export function reubicarSeparadores(
  separadores: readonly Separador[] | null | undefined,
  antes: readonly ConId[],
  despues: readonly ConId[],
): Separador[] {
  const lista = normalizarSeparadores(separadores, antes.length);
  return normalizarSeparadores(
    lista.map((s) => ({ ...s, posicion: posicionDeAncla(anclaEn(s.posicion, antes), despues, s.posicion) })),
    despues.length,
  );
}

/** Qué cambió en los separadores, para el registro de actividad: «Título agregado: Marcos», «Separadores reordenados». */
export function textoCambiosSeparadores(
  antes: readonly Separador[] | null | undefined,
  despues: readonly Separador[] | null | undefined,
): string[] {
  const previos = new Map((antes ?? []).map((s) => [s.id, s]));
  const nuevos = new Map((despues ?? []).map((s) => [s.id, s]));
  const nombre = (s: Separador) => (s.tipo === 'titulo' && s.texto ? `Título «${s.texto}»` : NOMBRE_SEPARADOR[s.tipo]);
  const partes: string[] = [];
  for (const s of despues ?? []) {
    const p = previos.get(s.id);
    if (!p) partes.push(`Separador agregado: ${nombre(s)}`);
    else if (p.tipo !== s.tipo || (p.texto ?? null) !== (s.texto ?? null)) partes.push(`Separador cambiado: ${nombre(p)} → ${nombre(s)}`);
  }
  for (const s of antes ?? []) if (!nuevos.has(s.id)) partes.push(`Separador quitado: ${nombre(s)}`);
  const comunes = (lista: readonly Separador[] | null | undefined, otros: Map<string, Separador>) =>
    (lista ?? []).filter((s) => otros.has(s.id)).map((s) => `${s.id}@${s.posicion}`);
  if (!partes.length && comunes(antes, nuevos).join() !== comunes(despues, previos).join()) partes.push('Separadores movidos');
  return partes;
}
