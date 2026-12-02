package cl.puertasneltume.cotizador.historial

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import cl.puertasneltume.cotizador.cotizar.ItemMenu
import cl.puertasneltume.cotizador.diseno.Aviso
import cl.puertasneltume.cotizador.diseno.BotonIcono
import cl.puertasneltume.cotizador.diseno.Iconos
import cl.puertasneltume.cotizador.diseno.LineaPasos
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.diseno.Pildora
import cl.puertasneltume.cotizador.diseno.PildoraEstado
import cl.puertasneltume.cotizador.diseno.Tarjeta
import cl.puertasneltume.cotizador.diseno.TituloSeccion
import cl.puertasneltume.cotizador.diseno.TonoAviso
import cl.puertasneltume.cotizador.nucleo.api.FalloApi
import cl.puertasneltume.cotizador.nucleo.modelo.EstadoCotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.EventoCotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.ResumenCotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.TipoDocumento
import cl.puertasneltume.cotizador.nucleo.reglas.Fechas
import cl.puertasneltume.cotizador.nucleo.reglas.SIN_CLIENTE
import cl.puertasneltume.cotizador.nucleo.reglas.autoria
import cl.puertasneltume.cotizador.nucleo.reglas.avancePedido
import cl.puertasneltume.cotizador.nucleo.reglas.estadoPago
import cl.puertasneltume.cotizador.nucleo.reglas.etiquetaEvento
import cl.puertasneltume.cotizador.nucleo.reglas.nombreProducto
import cl.puertasneltume.cotizador.nucleo.reglas.numeroCotizacion
import cl.puertasneltume.cotizador.nucleo.reglas.numeroNota
import cl.puertasneltume.cotizador.nucleo.reglas.pesos
import cl.puertasneltume.cotizador.nucleo.reglas.plural

// Fila del historial y hoja de actividad, con los mismos datos y textos que `Fila` de historial.tsx y actividad.tsx.

/** Filas por archivo CSV (`MAX_EXPORTACION` de src/servidor/exportar.ts). */
internal const val MAX_EXPORTACION = 5000

/** Una parte del CSV: «Parte 2: 5.001 a 7.300». */
data class ParteCsv(val parte: Int, val desde: Int, val hasta: Int)

/** Partes en que se descarga el CSV cuando el listado pasa de [MAX_EXPORTACION] filas; null si cabe en una (`partesCsv`). */
fun partesCsv(total: Int, porParte: Int = MAX_EXPORTACION): List<ParteCsv>? {
    val partes = maxOf(1, (total + porParte - 1) / porParte)
    if (partes < 2) return null
    return (0 until partes).map { i -> ParteCsv(i + 1, i * porParte + 1, minOf(total, (i + 1) * porParte)) }
}

/** «Hay 7.300 cotizaciones con estos filtros…»: el mismo texto que la web sobre los botones de las partes. */
internal fun textoPartes(total: Int, partes: Int) =
    "Hay ${miles(total)} cotizaciones con estos filtros y un archivo CSV admite ${miles(MAX_EXPORTACION)}. " +
        "Descárgalas en $partes partes, de la más reciente a la más antigua, o acota «Desde» y «Hasta» para un archivo por período."

internal fun textoBotonParte(p: ParteCsv) = "Parte ${p.parte}: ${miles(p.desde)} a ${miles(p.hasta)}"

private fun miles(n: Int) = cl.puertasneltume.cotizador.nucleo.reglas.NumerosCL.agruparMiles(n.toString())

/** Grupos por mes en el orden del listado (el servidor ordena por la última actualización), como `grupos` de la web. */
internal fun gruposPorMes(items: List<ResumenCotizacion>): List<Pair<String, List<ResumenCotizacion>>> {
    val grupos = mutableListOf<Pair<String, MutableList<ResumenCotizacion>>>()
    for (q in items) {
        val k = Fechas.mesAnio(q.fecha.ifEmpty { q.creada })
        val g = grupos.lastOrNull()
        if (g?.first == k) g.second += q else grupos += k to mutableListOf(q)
    }
    return grupos
}

/** «2 ítems · 1 pendiente · Notas N° 577 · Panguipulli, N° 59 · Santiago (anulada)». */
internal fun metaFila(r: ResumenCotizacion): String = buildString {
    append(plural(r.items, "ítem"))
    if (r.pendientes > 0) append(" · ").append(plural(r.pendientes, "pendiente"))
    if (r.notas.isNotEmpty()) {
        append(" · ").append(if (r.notas.size > 1) "Notas" else "Nota").append(' ')
        append(r.notas.joinToString(", ") { "${numeroNota(it.numero, it.fabrica)}${if (it.anulada) " (anulada)" else ""}" })
    }
}

/** «Factura» o «Boleta» en las aprobadas, como la marca `facturacion-doc` de la web; null si no corresponde. */
internal fun documentoFila(r: ResumenCotizacion): String? {
    if (r.estado != EstadoCotizacion.APROBADA) return null
    val doc = r.facturacion?.documento ?: r.facturacion?.tipo ?: return null
    return if (doc == TipoDocumento.FACTURA) "Factura" else "Boleta"
}

/** «Pago 50 % · $576.307»: el estado de pago con lo pagado al lado. */
internal fun pagoFila(r: ResumenCotizacion): String? =
    estadoPago(r)?.let { p -> if ((r.pagado ?: 0) > 0) "$p · ${pesos(r.pagado!!)}" else p }

/** «4 sept 2026, 11:07 p. m.»: la fecha de cada evento como `fechaHora` de actividad.tsx (es-CL, 12 horas). */
internal fun fechaHoraActividad(iso: String): String = runCatching {
    val f = Fechas.enChile(iso)
    val hora = if (f.hour % 12 == 0) 12 else f.hour % 12
    "${Fechas.corta(iso)}, ${String.format(java.util.Locale.ROOT, "%02d:%02d", hora, f.minute)} ${if (f.hour < 12) "a. m." else "p. m."}"
}.getOrDefault(iso)

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun FilaHistorial(r: ResumenCotizacion, abrir: () -> Unit, duplicar: () -> Unit, verActividad: () -> Unit, verPdf: (() -> Unit)?) {
    val c = Neltume.colores
    var menu by remember { mutableStateOf(false) }
    Tarjeta(abrir) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(numeroCotizacion(r.numero), style = MaterialTheme.typography.titleMedium, color = if (r.numero != null) c.tinta else c.apagado)
            Spacer(Modifier.weight(1f))
            Text(pesos(r.total), style = MaterialTheme.typography.titleMedium, color = c.tinta)
            Box {
                BotonIcono(Iconos.MasOpciones, "Acciones de ${numeroCotizacion(r.numero)}", { menu = true })
                DropdownMenu(menu, { menu = false }) {
                    ItemMenu("Abrir", Iconos.Externo) { menu = false; abrir() }
                    verPdf?.let { ItemMenu("Ver PDF", Iconos.Archivo) { menu = false; it() } }
                    ItemMenu("Duplicar", Iconos.Duplicar) { menu = false; duplicar() }
                    ItemMenu("Actividad", Iconos.Historial) { menu = false; verActividad() }
                }
            }
        }
        r.origen?.let { Text("Revisión de N° $it", style = MaterialTheme.typography.labelMedium, color = c.calidoTexto) }
        r.reemplazadaPor?.let { Text("Reemplazada por N° $it", style = MaterialTheme.typography.labelMedium, color = c.calidoTexto) }
        Text(r.cliente.nombre?.takeIf { it.isNotBlank() } ?: SIN_CLIENTE, style = MaterialTheme.typography.bodyMedium, color = c.tinta)
        Text(
            listOfNotNull(r.cliente.comuna?.takeIf { it.isNotBlank() } ?: "Sin comuna", r.cliente.proyecto?.takeIf { it.isNotBlank() }).joinToString(" · "),
            style = MaterialTheme.typography.bodySmall,
            color = c.apagado,
        )
        if (r.productos.isNotBlank()) Text(nombreProducto(r.productos), style = MaterialTheme.typography.bodySmall, color = c.apagado, maxLines = 2)
        Spacer(Modifier.height(8.dp))
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            PildoraEstado(r.estado)
            if (r.vencida && r.estado == EstadoCotizacion.EMITIDA) PildoraEstado(r.estado, vencida = true)
            documentoFila(r)?.let { Pildora(it, c.pizarraVelo, c.pizarra) }
            pagoFila(r)?.let { Pildora(it, c.tonal, c.tintaSuave) }
        }
        if (r.estado == EstadoCotizacion.BORRADOR || r.estado == EstadoCotizacion.APROBADA || r.estado == EstadoCotizacion.EMITIDA) {
            Spacer(Modifier.height(8.dp))
            val a = avancePedido(r)
            LineaPasos(a.hechos, a.actual, compacta = true)
        }
        Spacer(Modifier.height(8.dp))
        Text(
            "${Fechas.corta(r.fecha.ifEmpty { r.creada })} · ${metaFila(r)}",
            style = MaterialTheme.typography.labelSmall,
            color = c.apagado,
        )
    }
}

/** Eventos del más reciente al más antiguo: fecha, «tipo · usuario» y detalle, en ese orden (actividad.tsx). */
@Composable
internal fun ListaActividad(eventos: List<EventoCotizacion>?, error: String?) {
    val c = Neltume.colores
    when {
        error != null -> Aviso(error, tono = TonoAviso.PELIGRO)
        eventos == null -> CircularProgressIndicator(color = c.verde)
        eventos.isEmpty() -> Text(
            "Sin actividad registrada (las cotizaciones anteriores a este registro no la tienen).",
            style = MaterialTheme.typography.bodyMedium,
            color = c.apagado,
        )
        else -> eventos.reversed().forEach { ev ->
            Row(Modifier.padding(vertical = 8.dp)) {
                Box(Modifier.padding(top = 6.dp).width(8.dp).height(8.dp).background(c.verde, CircleShape))
                Spacer(Modifier.width(12.dp))
                Column {
                    Text(fechaHoraActividad(ev.fecha), style = MaterialTheme.typography.labelSmall, color = c.apagado)
                    Text("${etiquetaEvento(ev.tipo)}${ev.usuario?.takeIf { it.isNotBlank() }?.let { " · $it" } ?: ""}", style = MaterialTheme.typography.titleSmall, color = c.tinta)
                    ev.detalle?.takeIf { it.isNotBlank() }?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = c.tintaSuave) }
                }
            }
        }
    }
}

/** Registro de actividad de una cotización: se lee al abrir la hoja y se relee si cambia la versión. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun HojaActividad(r: ResumenCotizacion, vm: HistorialViewModel, alCerrar: () -> Unit) {
    val c = Neltume.colores
    var eventos by remember { mutableStateOf<List<EventoCotizacion>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(r.id, r.actualizada) {
        try {
            eventos = vm.actividad(r.id)
            error = null
        } catch (e: FalloApi) {
            error = e.message
        }
    }
    ModalBottomSheet(alCerrar, containerColor = c.superficie) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).navigationBarsPadding().padding(bottom = 16.dp)) {
            TituloSeccion("Actividad de la ${numeroCotizacion(r.numero)}", detalle = autoria(r.creadaPor, r.emitidaPor, r.aprobadaPor, r.anuladaPor))
            Spacer(Modifier.height(12.dp))
            ListaActividad(eventos, error)
        }
    }
}
