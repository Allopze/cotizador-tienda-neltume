package cl.puertasneltume.cotizador.historial

import cl.puertasneltume.cotizador.nucleo.reglas.ParteArchivo
import cl.puertasneltume.cotizador.nucleo.reglas.partesArchivo
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import cl.puertasneltume.cotizador.Contenedor
import cl.puertasneltume.cotizador.nucleo.api.Descarga
import cl.puertasneltume.cotizador.nucleo.api.FalloApi
import cl.puertasneltume.cotizador.nucleo.api.FiltrosHistorial
import cl.puertasneltume.cotizador.nucleo.modelo.EventoCotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.ResumenCotizacion
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.intOrNull

/** Chips de estado del historial (historial.tsx, `FILTROS`). */
enum class FiltroEstado(val etiqueta: String, val ayuda: String? = null) {
    TODAS("Todas"),
    BORRADOR("Borradores"),
    EMITIDA("Emitidas"),
    APROBADA("Aprobadas"),
    REEMPLAZADA("Reemplazadas", "Cambiadas por una revisión emitida: se consultan, pero ya no se aprueban"),
    ANULADA("Anuladas", "Sin efecto (por ejemplo, rechazadas por el cliente): su número no se reutiliza"),
    VENCEN("Vencen pronto", "Emitidas que vencen en los próximos 7 días"),
    SALDO("Con saldo pendiente", "Aprobadas con pagos por completar"),
    POR_FACTURAR("Por facturar", "Aprobadas pendientes de facturación"),
    PAPELERA("Papelera", "Borradores eliminados: se pueden restaurar"),
}

data class EstadoHistorial(
    val filtro: FiltroEstado = FiltroEstado.TODAS,
    val q: String = "",
    val desde: String? = null,
    val hasta: String? = null,
    val comercial: Set<String> = emptySet(),
    val operativo: Set<String> = emptySet(),
    val vendedora: String? = null,
    val items: List<ResumenCotizacion> = emptyList(),
    val total: Int = 0,
    val pagina: Int = 1,
    val cargando: Boolean = true,
    val cargandoMas: Boolean = false,
    val recargando: Boolean = false,
    val error: String? = null,
    val vendedoras: List<String> = emptyList(),
    /** Total con que se calcularon las partes del archivo (el listado pasa de un archivo); null sin partes. */
    val totalPartes: Int? = null,
    /** Parte que se descarga (0: el listado entero); null si no se exporta. */
    val exportandoParte: Int? = null,
    /** Mensaje del servidor al fallar la exportación, sobre la lista como en la web. */
    val errorExportar: String? = null,
) {
    val exportando: Boolean get() = exportandoParte != null
    val partesArchivo: List<ParteArchivo>? get() = totalPartes?.let { partesArchivo(it) }

    val filtros: FiltrosHistorial
        get() = FiltrosHistorial(
            q = q,
            estado = when (filtro) {
                FiltroEstado.BORRADOR -> "borrador"
                FiltroEstado.EMITIDA -> "emitida"
                FiltroEstado.APROBADA -> "aprobada"
                FiltroEstado.REEMPLAZADA -> "reemplazada"
                FiltroEstado.ANULADA -> "anulada"
                else -> null
            },
            vencenPronto = filtro == FiltroEstado.VENCEN,
            saldoPendiente = filtro == FiltroEstado.SALDO,
            porFacturar = filtro == FiltroEstado.POR_FACTURAR,
            desde = desde,
            hasta = hasta,
            comercial = comercial.toList(),
            operativo = operativo.toList(),
            vendedora = vendedora,
        )

    /** Filtros de la hoja (fechas, seguimiento, operación, vendedora) activos. */
    val filtrosHoja: Int get() = listOfNotNull(desde, hasta, vendedora).size + comercial.size + operativo.size

    val hayMas: Boolean get() = items.size < total
}

/** Historial: listado paginado (30 por página) con búsqueda y filtros; se relee al cambiar cualquier filtro. */
class HistorialViewModel(private val c: Contenedor) : ViewModel() {
    private val _estado = MutableStateFlow(EstadoHistorial())
    val estado: StateFlow<EstadoHistorial> = _estado.asStateFlow()
    private var carga: Job? = null

    init {
        cargar(espera = 0)
        viewModelScope.launch {
            runCatching { c.api.vendedoras() }.onSuccess { v -> _estado.update { it.copy(vendedoras = v) } }
        }
    }

    fun cambiar(espera: Long = 0, cambio: (EstadoHistorial) -> EstadoHistorial) {
        _estado.update(cambio)
        cargar(espera)
    }

    fun buscar(texto: String) = cambiar(300) { it.copy(q = texto) }

    fun limpiar() = cambiar { it.copy(q = "", desde = null, hasta = null, comercial = emptySet(), operativo = emptySet(), vendedora = null, filtro = FiltroEstado.TODAS) }

    fun recargar() {
        _estado.update { it.copy(recargando = true) }
        cargar(0)
    }

    private fun cargar(espera: Long) {
        carga?.cancel()
        carga = viewModelScope.launch {
            if (espera > 0) delay(espera)
            _estado.update { it.copy(cargando = it.items.isEmpty() || !it.recargando, error = null, totalPartes = null) }
            try {
                val d = c.api.listado(_estado.value.filtros, 1, POR_PAGINA)
                _estado.update { it.copy(items = d.cotizaciones, total = d.total, pagina = 1, cargando = false, recargando = false) }
            } catch (e: FalloApi) {
                _estado.update { it.copy(cargando = false, recargando = false, error = e.message) }
            }
        }
    }

    fun cargarMas() {
        val e = _estado.value
        if (!e.hayMas || e.cargandoMas || e.cargando) return
        viewModelScope.launch {
            _estado.update { it.copy(cargandoMas = true) }
            try {
                val d = c.api.listado(e.filtros, e.pagina + 1, POR_PAGINA)
                _estado.update { s ->
                    s.copy(
                        items = s.items + d.cotizaciones.filter { n -> s.items.none { it.id == n.id } },
                        total = d.total,
                        pagina = e.pagina + 1,
                        cargandoMas = false,
                        error = null,
                    )
                }
            } catch (x: FalloApi) {
                _estado.update { it.copy(cargandoMas = false, error = x.message) }
            }
        }
    }

    /**
     * Descarga en Excel (`exportar` de historial.tsx). Sin `parte`, si el listado no cabe en un archivo ofrece las partes
     * sin pedir nada; si creció desde que se cargó, el servidor responde con el total y también se ofrecen. Un fallo
     * deja el mensaje del servidor en [EstadoHistorial.errorExportar].
     */
    suspend fun exportar(parte: Int? = null): Descarga? {
        val e = _estado.value
        if (e.exportando) return null
        _estado.update { it.copy(errorExportar = null) }
        if (parte == null && partesArchivo(e.total) != null) {
            _estado.update { it.copy(totalPartes = e.total) }
            return null
        }
        _estado.update { it.copy(exportandoParte = parte ?: 0) }
        return try {
            c.api.exportarExcel(e.filtros, parte)
        } catch (x: FalloApi) {
            val total = (x.detalle?.get("total") as? JsonPrimitive)?.intOrNull
            if (x.codigo == "exportacion_por_partes" && parte == null && total != null) _estado.update { it.copy(totalPartes = total) }
            else _estado.update { it.copy(errorExportar = x.message) }
            null
        } finally {
            _estado.update { it.copy(exportandoParte = null) }
        }
    }

    fun cerrarPartes() = _estado.update { it.copy(totalPartes = null) }

    suspend fun actividad(id: String): List<EventoCotizacion> = c.api.detalle(id).eventos

    companion object {
        const val POR_PAGINA = 30
    }
}
