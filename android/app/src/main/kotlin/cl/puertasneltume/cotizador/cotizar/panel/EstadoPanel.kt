package cl.puertasneltume.cotizador.cotizar.panel

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import cl.puertasneltume.cotizador.nucleo.modelo.Cotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.EstadoCotizacion
import cl.puertasneltume.cotizador.nucleo.reglas.esEditable

/**
 * Lo que comparten la barra de arriba (menú «Más acciones»), la lista del panel y la barra del total: la emitida que
 * se está modificando y la cotización en la que se pidió «Agregar flete», ambas por id (como `modificando` y
 * `agregandoFlete` de src/app/cotizacion-panel.tsx). Abrir otra cotización no hereda el modo edición.
 */
@Stable
class EstadoPanel(modificando: String? = null, agregandoFlete: String? = null) {
    /** Id de la emitida en modo edición: el primer cambio crea su revisión. */
    var modificando by mutableStateOf(modificando)
    /** Id de la cotización con la línea de flete recién pedida (en $0 hasta guardar un valor). */
    var agregandoFlete by mutableStateOf(agregandoFlete)
    /** Cada pedido de ir a Despacho (desde el seguimiento) lo suma uno: la sección se abre y la lista baja a ella. */
    var pedidoDespacho by mutableIntStateOf(0)
    /** Índice del ítem cuyo detalle se abre (la copia recién duplicada); el panel lo abre y lo vuelve a null. */
    var abrirItem by mutableStateOf<Int?>(null)
    /** Datos escritos sin guardar, por campo o sección (`camposSueltos` de la web): el diálogo de emitir los advierte. */
    private val sueltos = mutableStateMapOf<String, Int>()
    val camposSinGuardar: Int get() = sueltos.values.sum()

    fun marcarSinGuardar(clave: String, cantidad: Int) {
        if (cantidad > 0) sueltos[clave] = cantidad else sueltos.remove(clave)
    }

    /** `puedeModificar` de la web: todo lo que no es una emitida, o la emitida en modo edición. */
    fun puedeModificar(q: Cotizacion) = q.estado != EstadoCotizacion.EMITIDA || modificando == q.id

    /** `admiteCambios` de la web: editable (borrador o emitida) y, si es emitida, en modo edición. */
    fun admiteCambios(q: Cotizacion) = esEditable(q) && puedeModificar(q)

    /** «Modificar» / «Terminar» de una emitida. */
    fun alternarModificar(q: Cotizacion) {
        modificando = if (puedeModificar(q)) null else q.id
    }

    /** «Modificar» desde la indicación del flete: entra en modo edición con la línea de flete abierta. */
    fun modificarConFlete(q: Cotizacion) {
        modificando = q.id
        agregandoFlete = q.id
    }

    /** La línea de flete se ve con monto, con descripción o recién pedida (`conFlete` de la web). */
    fun conFlete(q: Cotizacion) = q.flete > 0 || !q.fleteDescripcion.isNullOrEmpty() || agregandoFlete == q.id

    fun pedirDespacho() {
        pedidoDespacho++
    }

    companion object {
        val Guardador = listSaver<EstadoPanel, String?>(
            save = { listOf(it.modificando, it.agregandoFlete) },
            restore = { EstadoPanel(it[0], it[1]) },
        )
    }
}

/** El estado del panel abierto, para que cada sección informe lo que tiene escrito sin guardar. */
val LocalEstadoPanel = staticCompositionLocalOf<EstadoPanel?> { null }

/** Informa cuántos datos tiene `clave` escritos sin guardar; al salir de la pantalla deja de contarlos. */
@Composable
fun SinGuardar(clave: String, cantidad: Int) {
    val panel = LocalEstadoPanel.current ?: return
    LaunchedEffect(panel, clave, cantidad) { panel.marcarSinGuardar(clave, cantidad) }
    DisposableEffect(panel, clave) { onDispose { panel.marcarSinGuardar(clave, 0) } }
}

@Composable
fun recordarEstadoPanel(): EstadoPanel = rememberSaveable(saver = EstadoPanel.Guardador) { EstadoPanel() }

/** Texto del aviso de una emitida, el mismo de la web («aviso-revision»). */
fun textoAvisoRevision(modificando: Boolean) =
    if (modificando) "Modo edición: el primer cambio crea una revisión (una versión nueva en borrador que reemplazará a esta al emitirla) y este PDF se conserva."
    else "Para cambiarla se crea una revisión: una versión nueva en borrador que reemplazará a esta al emitirla. Este PDF se conserva."

/** «Copiar resumen» solo con ítems valorizados (`conItems` de la web). */
fun ofreceCopiarResumen(q: Cotizacion) = q.montos.lineas.isNotEmpty()

/** «Anular» se ofrece (habilitado o con su motivo) solo en una emitida o una aprobada, como en la web. */
fun ofreceAnular(q: Cotizacion) = q.estado == EstadoCotizacion.EMITIDA || q.estado == EstadoCotizacion.APROBADA

/** Solo el PDF vigente se comparte: el de una emitida o aprobada (`compartible` de src/app/cotizador.tsx). */
fun pdfCompartible(q: Cotizacion?, archivo: String) =
    q != null && archivo == q.pdf && (q.estado == EstadoCotizacion.EMITIDA || q.estado == EstadoCotizacion.APROBADA)
