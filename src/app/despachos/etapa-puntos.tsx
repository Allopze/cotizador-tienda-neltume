import {
  PASOS_DESPACHO,
  etiquetaIndicador,
  etiquetaPasoDespacho,
  type EtapaDespacho,
  type IndicadorDespacho,
} from '@/negocio/despachos';

/** «Paso 2 de 5: Producción. Falta …» o «Pedido completo. Completada el 02-12.». */
export const textoAccesibleEtapa = (e: EtapaDespacho) =>
  e.actual >= PASOS_DESPACHO.length
    ? `Pedido completo. ${e.falta}`
    : `Paso ${e.actual + 1} de ${PASOS_DESPACHO.length}: ${e.etiqueta}. ${e.falta}`;

/**
 * La etapa de una fila: cinco puntos unidos por un trazo (hecho, en curso, pendiente) y debajo «{etiqueta} ·
 * {falta}» en una línea, con el texto completo en `title` y para el lector de pantalla.
 */
export function EtapaPuntos({ etapa }: { etapa: EtapaDespacho }) {
  const linea = `${etapa.etiqueta} · ${etapa.falta}`;
  return (
    <span className="desp-etapa" title={linea}>
      <span className="desp-puntos" aria-hidden>
        {etapa.pasos.map((estado, i) => (
          <span key={PASOS_DESPACHO[i]} className={`paso-${estado}`}>
            <span className="paso-punto">{estado === 'hecho' ? '✓' : ''}</span>
          </span>
        ))}
      </span>
      <span className="desp-etapa-texto" aria-hidden>
        <b>{etapa.etiqueta}</b> · {etapa.falta}
      </span>
      <span className="sr-only">{textoAccesibleEtapa(etapa)}</span>
    </span>
  );
}

/** Los cinco pasos con su nombre (panel de gestión), con las clases de la línea de pasos del seguimiento. */
export function EtapaLinea({ etapa }: { etapa: EtapaDespacho }) {
  return (
    <ol className="pasos-linea desp-pasos" style={{ ['--n' as string]: PASOS_DESPACHO.length }} aria-label="Etapa del pedido">
      {PASOS_DESPACHO.map((paso, i) => {
        const estado = etapa.pasos[i];
        return (
          <li
            key={paso}
            className={`paso-${estado}`}
            aria-current={estado === 'actual' ? 'step' : undefined}
            style={{ ['--i' as string]: i }}
          >
            <span className="paso-punto" aria-hidden>
              {estado === 'hecho' ? '✓' : ''}
            </span>
            <b>{etiquetaPasoDespacho[paso]}</b>
          </li>
        );
      })}
    </ol>
  );
}

/** Etiqueta discreta con un punto de color: «Atrasado», «Sin guía», «Por facturar», «Sin datos de facturación». */
export function ChipIndicador({ indicador }: { indicador: IndicadorDespacho }) {
  return <span className={`desp-chip desp-chip-${indicador}`}>{etiquetaIndicador[indicador]}</span>;
}
