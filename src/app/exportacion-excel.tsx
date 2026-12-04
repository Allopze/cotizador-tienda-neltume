'use client';
import { useState } from 'react';
import { partesArchivo } from './formato';
import {
  ErrorSolicitud,
  esSilencioso,
  guardarArchivo,
  mensajeDe,
  pedirArchivo,
  pedirJSON,
} from './solicitud';

// Descargar un listado en Excel (Historial y Despachos): sin `parte` descarga el listado entero si cabe en un archivo; si
// no, ofrece las partes y nunca corta en silencio. Si el listado creció desde que se cargó, el servidor responde 409
// `exportacion_por_partes` con el total y también se ofrecen las partes.

interface Opciones {
  /** URL del Excel con los filtros vigentes y `formato=xlsx`; con `parte`, la de esa parte. */
  url: (parte?: number) => string;
  /** Identifica los filtros: las partes calculadas con otros filtros dejan de mostrarse. */
  clave: string;
  /** Total del listado cargado. */
  total: number;
  /** Nombre del archivo si el servidor no manda uno. */
  nombre: string;
}

export function useExportacionExcel({ url, clave, total, nombre }: Opciones) {
  /** Parte que se descarga (0: el listado entero); null si no se exporta. */
  const [exportando, setExportando] = useState<number | null>(null);
  const [error, setError] = useState('');
  // Listado más largo que un archivo: total y filtros con que se calcularon las partes.
  const [porPartes, setPorPartes] = useState<{ total: number; clave: string } | null>(null);
  const vigentes = porPartes?.clave === clave ? porPartes : null;

  async function exportar(parte?: number) {
    setError('');
    if (parte === undefined && partesArchivo(total)) {
      setPorPartes({ total, clave });
      return;
    }
    setExportando(parte ?? 0);
    try {
      const archivo = await pedirArchivo(url(parte));
      guardarArchivo(archivo.blob, archivo.nombre ?? nombre);
    } catch (e) {
      if (esSilencioso(e)) return;
      if (e instanceof ErrorSolicitud && e.status === 409 && parte === undefined) {
        const detalle = await pedirJSON(url()).then(
          () => null,
          (r) => (r instanceof ErrorSolicitud && r.codigo === 'exportacion_por_partes' ? r.detalle : null),
        );
        if (typeof detalle?.total === 'number') {
          setPorPartes({ total: detalle.total, clave });
          return;
        }
      }
      setError(mensajeDe(e));
    } finally {
      setExportando(null);
    }
  }

  return {
    exportando,
    error,
    /** Las partes por descargar, o null si no hay que partir el listado. */
    partes: vigentes ? partesArchivo(vigentes.total) : null,
    /** Total con que se calcularon las partes. */
    totalPartes: vigentes?.total ?? 0,
    exportar,
    cerrar: () => setPorPartes(null),
  };
}

type Exportacion = ReturnType<typeof useExportacionExcel>;

/** El aviso con un botón por parte («Parte 1: 1 a 5.000») y «Cerrar»; `texto` explica por qué hay partes. */
export function AvisoPartes({ exportacion, texto }: { exportacion: Exportacion; texto: string }) {
  const { partes, exportando, exportar, cerrar } = exportacion;
  if (!partes) return null;
  return (
    <div className="notice history-partes" role="status">
      <p>{texto}</p>
      <div className="history-partes-botones">
        {partes.map((p) => (
          <button
            key={p.parte}
            type="button"
            className="button secondary small"
            onClick={() => void exportar(p.parte)}
            disabled={exportando !== null}
          >
            {exportando === p.parte
              ? 'Preparando…'
              : `Parte ${p.parte}: ${p.desde.toLocaleString('es-CL')} a ${p.hasta.toLocaleString('es-CL')}`}
          </button>
        ))}
        <button type="button" className="link" onClick={cerrar}>
          Cerrar
        </button>
      </div>
    </div>
  );
}
