package cl.puertasneltume.cotizador.despachos

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import cl.puertasneltume.cotizador.Contenedor
import cl.puertasneltume.cotizador.nucleo.api.FalloApi
import cl.puertasneltume.cotizador.nucleo.api.FiltrosDespachos
import cl.puertasneltume.cotizador.nucleo.modelo.Detalle
import cl.puertasneltume.cotizador.nucleo.modelo.EstadoOperativo
import cl.puertasneltume.cotizador.nucleo.modelo.EtapaFiltro
import cl.puertasneltume.cotizador.nucleo.modelo.FilaDespacho
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject

data class EstadoDespachos(
    val filtros: FiltrosDespachos = FiltrosDespachos(),
    val filas: List<FilaDespacho> = emptyList(),
    val total: Int = 0,
    val pagina: Int = 1,
    val conteos: Map<EtapaFiltro, Int> = emptyMap(),
    val cargando: Boolean = true,
    val cargandoMas: Boolean = false,
    val recargando: Boolean = false,
    val error: String? = null,
    /** Pedido con la ficha abierta (se conserva al ir a un PDF o a la cotización y volver). */
    val abierta: String? = null,
    /** La ficha abierta, también si ya salió del listado (completada sin «Ver completados»). */
    val seleccionada: FilaDespacho? = null,
    /** Cotización y actividad de la ficha abierta (comentarios y «Volver al paso anterior»). */
    val detalle: Detalle? = null,
    val ocupado: Boolean = false,
) {
    val hayMas: Boolean get() = filas.size < total

    /** Filtros de la hoja (fábrica, transportista, fechas, atrasados, sin guía, por facturar) activos. */
    val filtrosHoja: Int
        get() = with(filtros) {
            listOfNotNull(fabrica, transportista?.takeIf { it.isNotBlank() }, desde, hasta).size +
                listOf(atrasados, sinGuia, porFacturar).count { it }
        }
}

/**
 * Despachos: pedidos con nota de pedido, 50 por página como el historial, con búsqueda y filtros que se conservan al
 * volver a la sección. Después de una acción solo se relee la fila del pedido (`api.filaDespacho`).
 */
class DespachosViewModel(private val c: Contenedor) : ViewModel() {
    private val _estado = MutableStateFlow(EstadoDespachos())
    val estado: StateFlow<EstadoDespachos> = _estado.asStateFlow()
    private var carga: Job? = null
    private var lecturaDetalle: Job? = null

    init {
        cargar(0)
    }

    fun cambiar(espera: Long = 0, cambio: (FiltrosDespachos) -> FiltrosDespachos) {
        _estado.update { it.copy(filtros = cambio(it.filtros)) }
        cargar(espera)
    }

    fun buscar(texto: String) = cambiar(300) { it.copy(q = texto) }

    /** «Limpiar filtros»: conserva solo el orden; también apaga «Ver completados», como la web (`SIN_FILTROS`). */
    fun limpiar() = cambiar { FiltrosDespachos(orden = it.orden) }

    fun alternarEtapa(e: EtapaFiltro) = cambiar { f -> f.copy(etapa = if (e in f.etapa) f.etapa - e else f.etapa + e) }

    fun recargar() {
        _estado.update { it.copy(recargando = true) }
        cargar(0)
    }

    private fun cargar(espera: Long) {
        carga?.cancel()
        carga = viewModelScope.launch {
            if (espera > 0) delay(espera)
            _estado.update { it.copy(cargando = it.filas.isEmpty() || !it.recargando, error = null) }
            try {
                val r = c.api.despachos(_estado.value.filtros, 1, POR_PAGINA)
                _estado.update { it.copy(filas = r.filas, total = r.total, pagina = 1, conteos = r.conteos, cargando = false, recargando = false) }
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
                val r = c.api.despachos(e.filtros, e.pagina + 1, POR_PAGINA)
                _estado.update { s ->
                    s.copy(
                        filas = s.filas + r.filas.filter { n -> s.filas.none { it.id == n.id } },
                        total = r.total,
                        pagina = e.pagina + 1,
                        conteos = r.conteos,
                        cargandoMas = false,
                        error = null,
                    )
                }
            } catch (x: FalloApi) {
                _estado.update { it.copy(cargandoMas = false, error = x.message) }
            }
        }
    }

    // --- Ficha de un pedido -------------------------------------------------------------------------------------

    /** Abre la ficha con la fila del listado y la relee: otra persona pudo avanzar el pedido desde la última carga. */
    fun abrir(fila: FilaDespacho) {
        _estado.update { it.copy(abierta = fila.id, seleccionada = fila, detalle = null) }
        refrescarFila(fila.id)
    }

    fun cerrar() {
        lecturaDetalle?.cancel()
        _estado.update { it.copy(abierta = null, seleccionada = null, detalle = null) }
    }

    /** Al volver a la sección (de un PDF o de la cotización): la ficha abierta se relee, por si cambió afuera. */
    fun alVolver() {
        _estado.value.abierta?.let { refrescarFila(it) }
    }

    private fun leerDetalle(id: String) {
        lecturaDetalle?.cancel()
        lecturaDetalle = viewModelScope.launch {
            val d = runCatching { c.api.detalle(id) }.getOrNull() ?: return@launch
            _estado.update { if (it.abierta == id) it.copy(detalle = d) else it }
        }
    }

    /**
     * Relee solo la fila de ese pedido. Si ya no es un pedido, sale del listado; si quedó completado y no se ven los
     * completados, también (la ficha abierta lo conserva para seguir trabajando).
     */
    fun refrescarFila(id: String) = viewModelScope.launch {
        val fila = try {
            c.api.filaDespacho(id)
        } catch (_: FalloApi) {
            return@launch
        }
        _estado.update { s ->
            val visible = fila != null && (s.filtros.completados || fila.estadoOperativo != EstadoOperativo.COMPLETADA)
            val estaba = s.filas.any { it.id == id }
            val filas = when {
                visible && estaba -> s.filas.map { if (it.id == id) fila!! else it }
                visible -> s.filas
                else -> s.filas.filter { it.id != id }
            }
            s.copy(
                filas = filas,
                total = s.total - (if (estaba && !visible) 1 else 0),
                seleccionada = if (s.abierta == id) fila ?: s.seleccionada else s.seleccionada,
            )
        }
        if (_estado.value.abierta == id) leerDetalle(id)
    }

    /**
     * Una acción sobre el pedido abierto (`POST /api/accion`) con su versión vigente. El error del servidor se muestra
     * tal cual; con un conflicto de versión, la fila se relee para reintentar con lo último.
     */
    fun accion(
        cuerpo: (FilaDespacho) -> JsonObject,
        avisar: (String, Boolean) -> Unit,
        exito: String? = null,
        alTerminar: (Boolean) -> Unit = {},
    ) {
        val fila = _estado.value.seleccionada ?: return
        if (_estado.value.ocupado) return
        viewModelScope.launch {
            _estado.update { it.copy(ocupado = true) }
            val ok = try {
                c.api.accion(cuerpo(fila))
                exito?.let { avisar(it, false) }
                true
            } catch (x: FalloApi) {
                avisar(x.message ?: "", true)
                false
            }
            _estado.update { it.copy(ocupado = false) }
            refrescarFila(fila.id).join()
            alTerminar(ok)
        }
    }

    companion object {
        const val POR_PAGINA = 50
    }
}
