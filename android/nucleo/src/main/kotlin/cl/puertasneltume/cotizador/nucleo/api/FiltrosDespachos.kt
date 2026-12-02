package cl.puertasneltume.cotizador.nucleo.api

import cl.puertasneltume.cotizador.nucleo.modelo.EtapaFiltro
import cl.puertasneltume.cotizador.nucleo.modelo.Fabrica
import cl.puertasneltume.cotizador.nucleo.reglas.limpiarTermino

/** Filtros de Despachos (`GET /api/despachos`, PLAN_DESPACHOS.md §2.3). */
data class FiltrosDespachos(
    val q: String = "",
    val etapa: List<EtapaFiltro> = emptyList(),
    val fabrica: Fabrica? = null,
    val transportista: String? = null,
    /** Rango de la fecha programada (YYYY-MM-DD, inclusive). */
    val desde: String? = null,
    val hasta: String? = null,
    val atrasados: Boolean = false,
    val sinGuia: Boolean = false,
    val porFacturar: Boolean = false,
    /** Suma los pedidos completados (por omisión no se ven). */
    val completados: Boolean = false,
    /** prioridad, pedido, -pedido, cliente, -cliente, salida, -salida, etapa o -etapa. */
    val orden: String? = null,
) {
    fun parametros(pagina: Int, porPagina: Int): Map<String, String?> = buildMap {
        limpiarTermino(q).takeIf { it.isNotEmpty() }?.let { put("q", it) }
        if (etapa.isNotEmpty()) put("etapa", etapa.joinToString(",") { it.clave })
        if (fabrica != null) put("fabrica", fabrica.clave)
        transportista?.trim()?.takeIf { it.isNotEmpty() }?.let { put("transportista", it) }
        if (desde != null) put("desde", desde)
        if (hasta != null) put("hasta", hasta)
        if (atrasados) put("atrasados", "true")
        if (sinGuia) put("sinGuia", "true")
        if (porFacturar) put("porFacturar", "true")
        if (completados) put("completados", "true")
        if (orden != null) put("orden", orden)
        put("pagina", pagina.toString())
        put("porPagina", porPagina.toString())
    }

    /** Hay algo que «Limpiar filtros» quitaría, «Ver completados» incluido (`hayFiltros`; el orden no cuenta). */
    val activos: Boolean
        get() = q.isNotBlank() || etapa.isNotEmpty() || fabrica != null || !transportista.isNullOrBlank() ||
            desde != null || hasta != null || atrasados || sinGuia || porFacturar || completados
}
