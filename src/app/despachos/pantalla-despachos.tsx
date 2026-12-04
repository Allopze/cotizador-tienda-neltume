'use client';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useSearchParams } from 'next/navigation';
import type { FilaDespacho, OrdenDespachos, RespuestaDespachos } from '@/negocio/despachos';
import { Avisos, useAvisos } from '../avisos';
import { Encabezado } from '../encabezado';
import { EncabezadoPagina } from '../encabezado-pagina';
import { AvisoPartes, useExportacionExcel } from '../exportacion-excel';
import { plural } from '../formato';
import { MAX_EXPORTACION } from '@/servidor/exportar';
import { esSilencioso, mensajeDe, pedirJSON } from '../solicitud';
import { FilaDespachoTabla, TarjetaDespacho } from './fila-despacho';
import { COLUMNAS_ORDEN, SIN_FILTROS, hayFiltros, leerFiltros, parametrosFiltros, siguienteOrden, urlListado, type ColumnaOrden, type FiltrosPantalla } from './filtros';
import { FiltrosDespachos, useTransportistas } from './filtros-despachos';
import { PanelDespacho } from './panel-despacho';
import '../despachos.css';

/** Bajo este ancho cada pedido es una tarjeta: la tabla de ocho columnas no cabe sin desplazarse a los lados. */
const CONSULTA_TARJETAS = '(max-width: 899px)';
const suscribirAncho = (avisar: () => void) => {
  const m = window.matchMedia(CONSULTA_TARJETAS);
  m.addEventListener('change', avisar);
  return () => m.removeEventListener('change', avisar);
};
const conTarjetas = () => window.matchMedia(CONSULTA_TARJETAS).matches;

/** Listado de Despachos: lee la página pedida con los filtros de la URL; se relee al cambiarlos. */
function useDespachos(filtros: FiltrosPantalla) {
  const [datos, setDatos] = useState<RespuestaDespachos | null>(null);
  const [error, setError] = useState('');
  const [releer, setReleer] = useState(0);
  /** Consulta ya respondida (o fallida): mientras no sea la vigente, el listado está cargando. */
  const [respondida, setRespondida] = useState('');
  const url = urlListado(filtros);
  const clave = `${url}#${releer}`;
  useEffect(() => {
    const control = new AbortController();
    pedirJSON<RespuestaDespachos>(url, { signal: control.signal, cache: 'no-store' })
      .then((d) => {
        setDatos(d);
        setError('');
        setRespondida(clave);
      })
      .catch((e) => {
        if (esSilencioso(e)) return;
        setError(mensajeDe(e));
        setRespondida(clave);
      });
    return () => control.abort();
  }, [url, clave]);
  const cargando = respondida !== clave;
  const recargar = useCallback(() => setReleer((n) => n + 1), []);
  /** Cambia una fila ya cargada por su versión nueva (después de una acción en el panel). */
  const reemplazar = useCallback(
    (fila: FilaDespacho) =>
      setDatos((d) => d && { ...d, filas: d.filas.map((f) => (f.id === fila.id ? fila : f)) }),
    [],
  );
  return { datos, error, cargando, recargar, reemplazar };
}

const COLUMNAS = ['Pedido', 'Cliente', 'Despacho a', 'Facturación', 'Transporte', 'Guía', 'Salida', 'Etapa'] as const;

/** Pantalla «Despachos»: pedidos con nota de pedido, su despacho, facturación y estado. Solo para la tienda. */
export function PantallaDespachos({ email, nombre }: { email: string; nombre: string }) {
  const { avisos, avisar, cerrar } = useAvisos();
  // Los filtros viven en la URL; una copia local hace que cada control responda en el mismo clic (el router ve la
  // URL nueva un momento después) y se vuelve a leer cada vez que la URL cambia (también atrás, adelante, un enlace).
  const parametros = useSearchParams();
  const enUrl = parametros.toString();
  const [leidos, setLeidos] = useState(enUrl);
  const [filtros, setFiltros] = useState(() => leerFiltros(parametros));
  if (enUrl !== leidos) {
    setLeidos(enUrl);
    setFiltros(leerFiltros(parametros));
  }
  const { datos, error, cargando, recargar, reemplazar } = useDespachos(filtros);
  const transportistas = useTransportistas();
  const tarjetas = useSyncExternalStore(suscribirAncho, conTarjetas, () => false);
  const [abierta, setAbierta] = useState<FilaDespacho | null>(null);
  /** La fila releída (al abrir el panel o después de una acción) reemplaza a la del listado. Estable: el panel la usa en un efecto. */
  const alCambiarFila = useCallback(
    (f: FilaDespacho) => {
      setAbierta(f);
      reemplazar(f);
    },
    [reemplazar],
  );
  const vigentes = useRef(filtros);
  useEffect(() => {
    vigentes.current = filtros;
  });

  /** Los filtros viajan en la URL (sin recargar la página): un cambio de filtro vuelve a la primera página. */
  const cambiar = useCallback((cambios: Partial<FiltrosPantalla>) => {
    const siguiente = { ...vigentes.current, pagina: 1, ...cambios };
    const p = parametrosFiltros(siguiente).toString();
    vigentes.current = siguiente;
    setFiltros(siguiente);
    window.history.replaceState(null, '', p ? `?${p}` : window.location.pathname);
  }, []);
  const ordenar = (columna: ColumnaOrden) => cambiar({ orden: siguienteOrden(filtros.orden, columna) });
  const filtrado = hayFiltros(filtros);
  const filas = datos?.filas ?? [];
  const paginas = datos ? Math.max(1, Math.ceil(datos.total / datos.porPagina)) : 1;
  // El Excel lleva los filtros y el orden de la pantalla, sin la página (`GET /api/despachos?formato=xlsx`).
  const filtrosExcel = parametrosFiltros({ ...filtros, pagina: 1 });
  const exportacion = useExportacionExcel({
    url: (parte) => {
      const p = new URLSearchParams(filtrosExcel);
      p.set('formato', 'xlsx');
      if (parte !== undefined) p.set('parte', String(parte));
      return `/api/despachos?${p}`;
    },
    clave: filtrosExcel.toString(),
    total: datos?.total ?? 0,
    nombre: 'despachos.xlsx',
  });

  const cabecera = (titulo: (typeof COLUMNAS)[number]) => {
    const columna = (COLUMNAS_ORDEN as Record<string, ColumnaOrden | undefined>)[titulo];
    if (!columna) return <th key={titulo} scope="col">{titulo}</th>;
    const orden: OrdenDespachos = filtros.orden;
    const sentido = orden === columna ? 'ascending' : orden === `-${columna}` ? 'descending' : undefined;
    return (
      <th key={titulo} scope="col" aria-sort={sentido}>
        <button type="button" className="desp-orden" onClick={() => ordenar(columna)} aria-label={`Ordenar por ${titulo}`}>
          {titulo}
          <span className={`desp-orden-icono${sentido ? ` ${sentido}` : ''}`} aria-hidden>
            <span>⌃</span>
            <span>⌄</span>
          </span>
        </button>
      </th>
    );
  };

  return (
    <div className="app-shell">
      <Encabezado email={email} nombre={nombre} pantalla="despachos" />
      <main className="pantalla-despachos">
        <EncabezadoPagina titulo="Despachos" id="despachos-titulo">
          <span className="heading-meta" aria-live="polite">
            {datos && !cargando ? plural(datos.total, 'pedido') : ''}
          </span>
          <button
            type="button"
            className="button secondary"
            onClick={() => void exportacion.exportar()}
            disabled={exportacion.exportando !== null || cargando || !datos?.total}
            title="Descarga los pedidos del listado, con los filtros aplicados, para abrir en Excel"
          >
            {exportacion.exportando === 0 ? 'Preparando Excel…' : 'Descargar Excel'}
          </button>
        </EncabezadoPagina>
        <p className="desp-bajada">Pedidos con nota de pedido: despacho, facturación y estado. Solo para la tienda.</p>
        <section className="desp-listado superficie" aria-labelledby="despachos-titulo" aria-busy={cargando}>
          <FiltrosDespachos filtros={filtros} cambiar={cambiar} conteos={datos?.conteos ?? null} transportistas={transportistas} />
          {exportacion.error && (
            <p className="desp-vacio campo-error" role="alert">
              {exportacion.error}
            </p>
          )}
          <AvisoPartes
            exportacion={exportacion}
            texto={`Hay ${exportacion.totalPartes.toLocaleString('es-CL')} pedidos con estos filtros y un archivo de Excel admite ${MAX_EXPORTACION.toLocaleString('es-CL')}. Descárgalos en ${exportacion.partes?.length ?? 0} partes, en el orden del listado, o acota «Programada desde» y «Programada hasta» para un archivo por período.`}
          />
          {error && (
            <div className="desp-vacio" role="alert">
              <p>No se pudo cargar Despachos.</p>
              <p className="muted">{error}</p>
              <button type="button" className="button secondary small" onClick={recargar}>
                Reintentar
              </button>
            </div>
          )}
          {!datos ? (
            !error && <p className="desp-vacio muted">Cargando…</p>
          ) : !filas.length ? (
            !error &&
            (filtrado ? (
              <div className="desp-vacio">
                <p>Ningún pedido coincide con los filtros.</p>
                <button type="button" className="button secondary small" onClick={() => cambiar({ ...SIN_FILTROS, orden: filtros.orden })}>
                  Limpiar filtros
                </button>
              </div>
            ) : (
              <div className="desp-vacio">
                <p>No hay pedidos por despachar.</p>
                <p className="muted">Los pedidos aparecen aquí cuando se genera su nota de pedido.</p>
              </div>
            ))
          ) : tarjetas ? (
            <ul className="desp-tarjetas">
              {filas.map((f) => (
                <TarjetaDespacho key={f.id} fila={f} abrir={setAbierta} abierta={abierta?.id === f.id} />
              ))}
            </ul>
          ) : (
            <div className="desp-tabla-marco">
              <table className="desp-tabla">
                <thead>
                  <tr>
                    {COLUMNAS.map(cabecera)}
                    <th scope="col">
                      <span className="sr-only">Abrir cotización</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filas.map((f) => (
                    <FilaDespachoTabla key={f.id} fila={f} abrir={setAbierta} abierta={abierta?.id === f.id} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {datos && paginas > 1 && (
            <nav className="desp-paginas" aria-label="Páginas">
              <button
                type="button"
                className="button secondary small"
                disabled={filtros.pagina <= 1}
                onClick={() => cambiar({ pagina: filtros.pagina - 1 })}
              >
                Anterior
              </button>
              <span>
                Página {filtros.pagina} de {paginas}
              </span>
              <button
                type="button"
                className="button secondary small"
                disabled={filtros.pagina >= paginas}
                onClick={() => cambiar({ pagina: filtros.pagina + 1 })}
              >
                Siguiente
              </button>
            </nav>
          )}
        </section>
      </main>
      {abierta && (
        <PanelDespacho
          fila={abierta}
          transportistas={transportistas}
          alCambiar={alCambiarFila}
          alCerrar={() => {
            setAbierta(null);
            recargar();
          }}
          avisar={avisar}
        />
      )}
      <Avisos avisos={avisos} cerrar={cerrar} />
    </div>
  );
}
