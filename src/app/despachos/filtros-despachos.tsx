'use client';
import { useEffect, useState } from 'react';
import { ETAPAS_FILTRO, etiquetaPasoDespacho, type FiltroEtapa } from '@/negocio/despachos';
import { FABRICAS, nombreFabrica, sinTransportista, type Fabrica } from '@/negocio/estado';
import { pedirJSON } from '../solicitud';
import { SIN_FILTROS, hayFiltros, type FiltrosPantalla } from './filtros';

const ESPERA_BUSQUEDA = 300;

/** Transportistas de Ajustes, para el filtro y las sugerencias del panel. Sin respuesta, la lista queda vacía. */
export function useTransportistas() {
  const [lista, setLista] = useState<string[]>([]);
  useEffect(() => {
    const control = new AbortController();
    pedirJSON<{ configuracion?: { transportistas?: string[] } }>('/api/configuracion-negocio', {
      signal: control.signal,
      cache: 'no-store',
    })
      .then((d) => setLista((d.configuracion?.transportistas ?? []).filter((t) => !sinTransportista(t))))
      .catch(() => {});
    return () => control.abort();
  }, []);
  return lista;
}

interface Props {
  filtros: FiltrosPantalla;
  cambiar: (cambios: Partial<FiltrosPantalla>) => void;
  conteos: Record<FiltroEtapa, number> | null;
  transportistas: string[];
}

/**
 * Búsqueda, chips de etapa con su conteo y, bajo «Filtros» en el teléfono, fábrica, transportista, rango de fecha
 * programada, «Atrasados», «Sin guía», «Por facturar» y «Ver completados».
 */
export function FiltrosDespachos({ filtros, cambiar, conteos, transportistas }: Props) {
  // La búsqueda se escribe aquí y viaja a la URL cuando se deja de escribir.
  const [texto, setTexto] = useState(filtros.q);
  const [vistoQ, setVistoQ] = useState(filtros.q);
  if (filtros.q !== vistoQ) {
    setVistoQ(filtros.q);
    setTexto(filtros.q);
  }
  useEffect(() => {
    if (texto === filtros.q) return;
    const t = setTimeout(() => cambiar({ q: texto }), ESPERA_BUSQUEDA);
    return () => clearTimeout(t);
  }, [texto, filtros.q, cambiar]);
  const [abiertos, setAbiertos] = useState(false);
  const alternarEtapa = (e: FiltroEtapa) =>
    cambiar({ etapa: filtros.etapa.includes(e) ? filtros.etapa.filter((x) => x !== e) : [...filtros.etapa, e] });
  const opcionesTransportista = [...new Set([...(filtros.transportista ? [filtros.transportista] : []), ...transportistas])];
  const marca = (clave: 'atrasados' | 'sinGuia' | 'porFacturar' | 'completados', etiqueta: string) => (
    <label className="desp-marca">
      <input type="checkbox" checked={filtros[clave]} onChange={(e) => cambiar({ [clave]: e.target.checked })} />
      <span>{etiqueta}</span>
    </label>
  );
  return (
    <div className="desp-filtros">
      <div className="desp-filtros-fila">
        <label className="history-search desp-buscar">
          <span className="sr-only">Buscar</span>
          <input
            type="search"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="N°, nota, cliente, RUT, dirección o guía"
            maxLength={200}
          />
        </label>
        <div className="history-filters desp-etapas" role="group" aria-label="Etapa">
          {ETAPAS_FILTRO.map((e) => (
            <button key={e} type="button" aria-pressed={filtros.etapa.includes(e)} onClick={() => alternarEtapa(e)}>
              {etiquetaPasoDespacho[e]}
              {conteos ? <span className="desp-conteo"> {conteos[e]}</span> : null}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="button secondary small desp-filtros-abrir"
          aria-expanded={abiertos}
          aria-controls="desp-filtros-mas"
          onClick={() => setAbiertos((v) => !v)}
        >
          Filtros
        </button>
      </div>
      <div id="desp-filtros-mas" className={`desp-filtros-mas${abiertos ? ' abiertos' : ''}`}>
        <div className="history-seguimiento">
          <label>
            <span>Fábrica</span>
            <select value={filtros.fabrica} onChange={(e) => cambiar({ fabrica: e.target.value as Fabrica | '' })}>
              <option value="">Todas</option>
              {FABRICAS.map((f) => (
                <option key={f} value={f}>
                  {nombreFabrica[f]}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Transportista</span>
            <select value={filtros.transportista} onChange={(e) => cambiar({ transportista: e.target.value })}>
              <option value="">Todos</option>
              {opcionesTransportista.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="history-fechas">
          <label>
            <span>Programada desde</span>
            <input
              type="date"
              value={filtros.desde}
              max={filtros.hasta || undefined}
              onChange={(e) => cambiar({ desde: e.target.value })}
            />
          </label>
          <label>
            <span>Programada hasta</span>
            <input
              type="date"
              value={filtros.hasta}
              min={filtros.desde || undefined}
              onChange={(e) => cambiar({ hasta: e.target.value })}
            />
          </label>
        </div>
        <div className="desp-marcas">
          {marca('atrasados', 'Atrasados')}
          {marca('sinGuia', 'Sin guía')}
          {marca('porFacturar', 'Por facturar')}
          <label className="desp-interruptor">
            <input
              type="checkbox"
              role="switch"
              checked={filtros.completados}
              onChange={(e) => cambiar({ completados: e.target.checked })}
            />
            <span>Ver completados</span>
          </label>
        </div>
        {hayFiltros(filtros) && (
          <button type="button" className="link" onClick={() => cambiar({ ...SIN_FILTROS, orden: filtros.orden })}>
            Limpiar filtros
          </button>
        )}
      </div>
    </div>
  );
}
