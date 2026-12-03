package cl.puertasneltume.cotizador.cotizar

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SelectableDates
import androidx.compose.material3.Text
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import cl.puertasneltume.cotizador.comun.LocalContenedor
import cl.puertasneltume.cotizador.cotizar.operacion.DialogoRetroceso
import cl.puertasneltume.cotizador.cotizar.operacion.FacturacionOperacion
import cl.puertasneltume.cotizador.cotizar.operacion.HojaReparto
import cl.puertasneltume.cotizador.cotizar.operacion.PagosOperacion
import cl.puertasneltume.cotizador.cotizar.operacion.PasosPedido
import cl.puertasneltume.cotizador.diseno.Bandeja
import cl.puertasneltume.cotizador.diseno.BotonPrincipal
import cl.puertasneltume.cotizador.diseno.BotonSecundario
import cl.puertasneltume.cotizador.diseno.BotonTexto
import cl.puertasneltume.cotizador.diseno.Campo
import cl.puertasneltume.cotizador.diseno.Divisor
import cl.puertasneltume.cotizador.diseno.Hoja
import cl.puertasneltume.cotizador.diseno.Iconos
import cl.puertasneltume.cotizador.diseno.Movimiento
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.diseno.Pildora
import cl.puertasneltume.cotizador.diseno.Radios
import cl.puertasneltume.cotizador.diseno.Rotulo
import cl.puertasneltume.cotizador.nucleo.api.Acciones
import cl.puertasneltume.cotizador.nucleo.api.texto
import cl.puertasneltume.cotizador.nucleo.modelo.Cotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.EstadoComercial
import cl.puertasneltume.cotizador.nucleo.modelo.EstadoCotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.EstadoOperativo
import cl.puertasneltume.cotizador.nucleo.modelo.Fabrica
import cl.puertasneltume.cotizador.nucleo.modelo.NotaPedido
import cl.puertasneltume.cotizador.nucleo.reglas.exigeReceptor
import cl.puertasneltume.cotizador.nucleo.reglas.EtapaProduccion
import cl.puertasneltume.cotizador.nucleo.reglas.FABRICAS
import cl.puertasneltume.cotizador.nucleo.reglas.Fechas
import cl.puertasneltume.cotizador.nucleo.reglas.Limites
import cl.puertasneltume.cotizador.nucleo.reglas.anticipoMinimo
import cl.puertasneltume.cotizador.nucleo.reglas.esLibre
import cl.puertasneltume.cotizador.nucleo.reglas.etapaProduccion
import cl.puertasneltume.cotizador.nucleo.reglas.etiquetaComercial
import cl.puertasneltume.cotizador.nucleo.reglas.etiquetaDocumentoFacturacion
import cl.puertasneltume.cotizador.nucleo.reglas.etiquetaFacturacion
import cl.puertasneltume.cotizador.nucleo.reglas.etiquetaOperativo
import cl.puertasneltume.cotizador.nucleo.reglas.fabricaDeNota
import cl.puertasneltume.cotizador.nucleo.reglas.nombreFabrica
import cl.puertasneltume.cotizador.nucleo.reglas.numeroCotizacion
import cl.puertasneltume.cotizador.nucleo.reglas.numeroNota
import cl.puertasneltume.cotizador.nucleo.reglas.operacionDe
import cl.puertasneltume.cotizador.nucleo.reglas.ordenarNotas
import cl.puertasneltume.cotizador.nucleo.reglas.pesos
import cl.puertasneltume.cotizador.nucleo.reglas.plural
import cl.puertasneltume.cotizador.nucleo.reglas.porcentaje
import cl.puertasneltume.cotizador.nucleo.reglas.retrocesoOperativo
import cl.puertasneltume.cotizador.nucleo.reglas.sinTransportista
import cl.puertasneltume.cotizador.nucleo.reglas.totalPagado
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject


private data class Siguiente(val titulo: String, val detalle: String, val etiqueta: String?, val accion: (() -> Unit)?)

/**
 * Seguimiento del pedido (seguimiento-operacion.tsx): los ocho pasos, el pago recibido, la «Siguiente acción», las
 * notas por fábrica, los pagos, la facturación y las notas internas. En una emitida: esperar la aprobación.
 * `irADespacho` lleva a la sección Despacho cuando falta el transportista.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun SeccionSeguimiento(vm: CotizadorViewModel, q: Cotizacion, ocupado: Boolean, irADespacho: (() -> Unit)? = null) {
    val c = Neltume.colores
    val api = LocalContenedor.current.api
    val aprobada = q.estado == EstadoCotizacion.APROBADA
    val notas = ordenarNotas(q.notas)
    val vigentes = notas.filter { !it.anulada }
    val varias = vigentes.size > 1
    val pagado = totalPagado(q)
    val total = q.montos.total
    val saldo = (total - pagado).coerceAtLeast(0)
    val porcentajePagado = if (total > 0) pagado * 100.0 / total else 0.0
    val minimo = anticipoMinimo(total)
    val operacion = operacionDe(q)
    val comercial = q.estadoComercial ?: if (q.estado == EstadoCotizacion.EMITIDA) EstadoComercial.ENVIADA else EstadoComercial.PENDIENTE
    var reparto by remember { mutableStateOf<Boolean?>(null) }
    var retroceder by remember { mutableStateOf(false) }
    var envios by remember(q.id) { mutableStateOf<List<JsonObject>>(emptyList()) }
    LaunchedEffect(q.id, q.notas.size) {
        if (q.notas.isNotEmpty()) envios = runCatching {
            (api.obtenerJson("api/integracion/envios", mapOf("cotizacion" to q.id))["envios"] as? JsonArray)?.map { it as JsonObject }
        }.getOrNull().orEmpty()
    }

    fun operar(paso: String, titulo: String, efecto: String, aceptar: String, nota: NotaPedido? = null) =
        vm.confirmarYFlujo(titulo, efecto, aceptar) { Acciones.operacion(it.id, it.actualizada, paso, if (varias) nota?.fabrica else null) }

    fun pasoProduccion(nota: NotaPedido): Pair<String, () -> Unit>? {
        val fabrica = fabricaDeNota(nota)
        val en = if (varias) " en $fabrica" else ""
        return when (etapaProduccion(nota)) {
            EtapaProduccion.PENDIENTE -> "Iniciar producción$en" to {
                operar(
                    "iniciar_produccion",
                    "¿Iniciar producción$en?",
                    if (varias) "La nota de pedido ${numeroNota(nota.numero, nota.fabrica)} pasa a «En producción»: queda registrado que el pedido entró a la fábrica de $fabrica."
                    else "La operación pasa a «En producción»: queda registrado que el pedido entró a fábrica.",
                    "Iniciar producción$en",
                    nota,
                )
            }
            EtapaProduccion.EN_PRODUCCION -> {
                val ultima = vigentes.all { it === nota || etapaProduccion(it) == EtapaProduccion.TERMINADA }
                "Marcar producción terminada$en" to {
                    operar(
                        "produccion_terminada",
                        "¿Producción terminada$en?",
                        when {
                            !ultima -> "Queda registrado que $fabrica terminó su parte. El pedido pasa a despacho cuando terminen todas las fábricas."
                            pagado < total -> "Queda registrado que fábrica terminó el pedido; faltan ${pesos(saldo)} para poder despacharlo."
                            else -> "Queda registrado que fábrica terminó el pedido; ya está pagado y puede prepararse el despacho."
                        },
                        "Marcar producción terminada$en",
                        nota,
                    )
                }
            }
            EtapaProduccion.TERMINADA -> null
        }
    }

    val lineasReparto = q.montos.lineas.filter { it.indice != null && !esLibre(q.solicitudes.getOrNull(it.indice!!)) }
    val todasAsignadas = lineasReparto.all { q.solicitudes.getOrNull(it.indice!!)?.fabrica != null }
    val asignadas = lineasReparto.mapNotNull { q.solicitudes.getOrNull(it.indice!!)?.fabrica }.toSet()
    val textoGenerar = if (todasAsignadas && asignadas.size == 1) "Generar nota de pedido" else "Generar notas de pedido"
    val pedirVista = remember { androidx.compose.foundation.relocation.BringIntoViewRequester() }
    val foco = remember { androidx.compose.ui.focus.FocusRequester() }
    val alcance = rememberCoroutineScope()
    val irAPago: () -> Unit = {
        alcance.launch {
            pedirVista.bringIntoView()
            runCatching { foco.requestFocus() }
        }
    }
    val vistaNumero = remember { androidx.compose.foundation.relocation.BringIntoViewRequester() }
    val focoNumero = remember { androidx.compose.ui.focus.FocusRequester() }
    val irAFacturacion: () -> Unit = {
        alcance.launch {
            vistaNumero.bringIntoView()
            runCatching { focoNumero.requestFocus() }
        }
    }
    val siguiente: Siguiente? = when {
        !aprobada -> null
        vigentes.isEmpty() -> if (pagado < minimo)
            Siguiente("Registrar anticipo", "La nota de pedido se habilita al registrar ${pesos(minimo)} (${Limites.ANTICIPO_TEXTO}).", "Ir a pagos", irAPago)
        else Siguiente(
            textoGenerar,
            if (todasAsignadas) "El anticipo está registrado. Prepara el documento de cada fábrica con sus ítems."
            else "El anticipo está registrado. Elige la fábrica de cada ítem y prepara el documento de cada una.",
            textoGenerar,
        ) { reparto = true }
        pagado < minimo -> Siguiente("Completar anticipo", "La producción requiere al menos ${pesos(minimo)} pagado.", "Ir a pagos", irAPago)
        else -> when (operacion) {
            EstadoOperativo.PEDIDO_GENERADO, EstadoOperativo.EN_PRODUCCION -> {
                val nota = vigentes.firstOrNull { etapaProduccion(it) == EtapaProduccion.PENDIENTE }
                    ?: vigentes.firstOrNull { etapaProduccion(it) == EtapaProduccion.EN_PRODUCCION }
                val paso = nota?.let { pasoProduccion(it) }
                if (nota == null || paso == null) Siguiente("Revisar la producción", "Revisa el avance de cada nota de pedido.", null, null)
                else {
                    val iniciar = etapaProduccion(nota) == EtapaProduccion.PENDIENTE
                    val otra = if (varias) vigentes.firstOrNull { it !== nota && etapaProduccion(it) == EtapaProduccion.EN_PRODUCCION } else null
                    Siguiente(
                        if (iniciar) paso.first else "Cerrar producción${if (varias) " en ${fabricaDeNota(nota)}" else ""}",
                        if (iniciar) "${otra?.let { "${fabricaDeNota(it)} ya está fabricando su nota (N° ${it.numero}). " } ?: ""}La nota de pedido ${numeroNota(nota.numero, nota.fabrica)} ya está generada. Registra el inicio cuando pase a fábrica."
                        else "Confirma que ${if (varias) fabricaDeNota(nota) else "fábrica"} terminó ${if (varias) "su parte" else "el pedido"}.",
                        paso.first,
                        paso.second,
                    )
                }
            }
            EstadoOperativo.SALDO_PENDIENTE -> Siguiente("Registrar saldo", "Faltan ${pesos(saldo)} para continuar con el despacho.", "Ir a pagos", irAPago)
            EstadoOperativo.PAGADA -> if (pagado >= total) Siguiente("Preparar despacho", "El pedido está pagado. Indica que está listo para despacho.", "Marcar lista para despacho") {
                operar("lista_despacho", "¿Lista para despacho?", "El pedido queda «Lista para despacho» y desde ahí sus pagos ya no se pueden anular.", "Marcar lista para despacho")
            } else Siguiente("Registrar saldo", "Faltan ${pesos(saldo)} para continuar con el despacho.", "Ir a pagos", irAPago)
            EstadoOperativo.LISTA_DESPACHO -> if (sinTransportista(q.despacho?.transporte))
                Siguiente("Indicar transportista", "Completa el transportista en Despacho antes de registrar la salida.", "Completar despacho", irADespacho)
            else Siguiente("Registrar despacho", "El pedido está listo y tiene transportista asignado.", "Registrar despacho") {
                operar("despachada", "¿Registrar el despacho?", "Queda registrada la salida con ${q.despacho?.transporte}; los datos de despacho ya no se podrán editar.", "Registrar despacho")
            }
            EstadoOperativo.DESPACHADA -> Siguiente("Completar operación", "Confirma el cierre del pedido despachado.", "Completar operación") {
                operar("completada", "¿Completar la operación?", "La operación queda «Completada»; solo faltará registrar la facturación si aún no está.", "Completar operación")
            }
            EstadoOperativo.COMPLETADA -> if (q.facturacion?.facturada == true)
                Siguiente("Operación completada", "El pedido y su facturación están registrados.", null, null)
            else Siguiente("Registrar facturación", "El pedido está completo; falta registrar la factura o boleta.", "Ir a facturación", irAFacturacion)
            else -> Siguiente("Revisar el siguiente paso", "Revisa pagos, producción y despacho para continuar.", "Ir a pagos", irAPago)
        }
    }
    val previo = retrocesoOperativo(q)
    val produciendo = aprobada && pagado >= minimo && (operacion == EstadoOperativo.PEDIDO_GENERADO || operacion == EstadoOperativo.EN_PRODUCCION)

    Hoja {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                if (aprobada) "Seguimiento del pedido" else "Esperando la aprobación del cliente",
                style = MaterialTheme.typography.headlineSmall,
                color = c.tinta,
                modifier = Modifier.weight(1f),
            )
            if (aprobada || pagado > 0) Pildora("${porcentaje(porcentajePagado)} pagado", c.tonal, c.tintaSuave)
        }
        Spacer(Modifier.height(14.dp))
        PasosPedido(q)
        if (aprobada) {
            Spacer(Modifier.height(14.dp))
            Bandeja {
                Rotulo("Pago recibido")
                Text("${pesos(pagado)} de ${pesos(total)}", style = MaterialTheme.typography.headlineSmall, color = c.tinta)
                Spacer(Modifier.height(8.dp))
                BarraProgreso(porcentajePagado.toFloat() / 100f)
                Spacer(Modifier.height(6.dp))
                Text("${porcentaje(porcentajePagado)} pagado · ${pesos(saldo)} pendiente", style = MaterialTheme.typography.bodySmall, color = c.apagado)
            }
            siguiente?.let { s ->
                Spacer(Modifier.height(12.dp))
                Column(Modifier.fillMaxWidth().clip(Radios.lg).border(1.dp, c.verde.copy(alpha = 0.35f), Radios.lg).padding(16.dp)) {
                    Rotulo("Siguiente acción", color = c.verde)
                    Text(s.titulo, style = MaterialTheme.typography.headlineSmall, color = c.tinta)
                    Text(s.detalle, style = MaterialTheme.typography.bodyMedium, color = c.tintaSuave)
                    if (s.accion != null && s.etiqueta != null) {
                        Spacer(Modifier.height(10.dp))
                        BotonPrincipal(s.etiqueta, s.accion, Modifier.fillMaxWidth(), habilitado = !ocupado)
                    }
                    if (previo != null) BotonTexto("Volver al paso anterior", { retroceder = true }, icono = Iconos.Volver, habilitado = !ocupado)
                }
            }
        }
        if (aprobada && notas.isNotEmpty()) {
            Spacer(Modifier.height(16.dp))
            Text(if (notas.size > 1) "Notas de pedido" else "Nota de pedido", style = MaterialTheme.typography.titleMedium, color = c.tinta)
            notas.forEach { n ->
                val envio = if (n.anulada) null else envios.firstOrNull { it.texto("fabrica") == n.fabrica?.clave }
                val textoEnvio = when (envio?.texto("estado")) {
                    "entregado" -> "Enviada a fábrica"
                    "fallido" -> "No llegó a la fábrica"
                    "pendiente" -> "Pendiente de envío"
                    else -> null
                }
                val paso = if (produciendo && varias && !n.anulada) pasoProduccion(n) else null
                Column(Modifier.padding(vertical = 8.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(n.fabrica?.let { "Fábrica ${nombreFabrica[it]}" } ?: "Sin fábrica asignada", style = MaterialTheme.typography.titleSmall, color = c.tinta)
                            Text("N° ${n.numero} · ${plural(n.montos.lineas.size, "ítem")}", style = MaterialTheme.typography.bodySmall, color = c.apagado)
                            // Nota de Panguipulli: quien recibe, o «No informado» si se generó antes de pedirlo.
                            if (exigeReceptor(n.fabrica)) Text("Quien recibe: ${n.despacho.recibeNombre?.takeIf { it.isNotBlank() } ?: "No informado"}", style = MaterialTheme.typography.bodySmall, color = c.apagado)
                        }
                        Pildora(if (n.anulada) "Anulada" else etapaProduccion(n).etiqueta, if (n.anulada) c.peligroVelo else c.tonal, if (n.anulada) c.peligro else c.tintaSuave)
                    }
                    val fallido = envio?.texto("estado") == "fallido"
                    if (textoEnvio != null) Pildora(
                        textoEnvio,
                        if (fallido) c.peligroVelo else c.verdePalido,
                        if (fallido) c.peligro else c.verde,
                        Modifier.padding(top = 6.dp),
                        icono = Iconos.Fabrica,
                    )
                    // En la web es la ayuda de la píldora; en el teléfono va escrito debajo.
                    if (fallido) envio?.texto("ultimo_error")?.takeIf { it.isNotBlank() }?.let {
                        Text(it, style = MaterialTheme.typography.bodySmall, color = c.peligro, modifier = Modifier.padding(top = 4.dp))
                    }
                    if (paso != null) BotonSecundario(paso.first, paso.second, Modifier.padding(top = 6.dp), habilitado = !ocupado)
                }
            }
        }
        if (notas.isEmpty() && lineasReparto.isNotEmpty()) {
            Spacer(Modifier.height(16.dp))
            Text("Fábricas", style = MaterialTheme.typography.titleMedium, color = c.tinta)
            val partes = FABRICAS.mapNotNull { f ->
                val n = lineasReparto.count { q.solicitudes[it.indice!!].fabrica == f }
                if (n > 0) "${nombreFabrica[f]}: ${plural(n, "ítem")}" else null
            }.toMutableList()
            val sin = lineasReparto.count { q.solicitudes[it.indice!!].fabrica == null }
            if (sin > 0) partes += "${if (partes.isNotEmpty()) "sin" else "Sin"} fábrica: ${plural(sin, "ítem")}"
            Text("${partes.joinToString(" · ")}. Cada fábrica recibe su propia nota de pedido con sus ítems.", style = MaterialTheme.typography.bodySmall, color = c.apagado)
            BotonSecundario("Repartir entre fábricas", { reparto = false }, Modifier.padding(top = 6.dp), icono = Iconos.Fabrica, habilitado = !ocupado)
        }
        Spacer(Modifier.height(14.dp))
        Divisor()
        Spacer(Modifier.height(10.dp))
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Pildora("Comercial: ${etiquetaComercial.getValue(comercial)}", c.tonal, c.tintaSuave)
            Pildora("Operación: ${etiquetaOperativo.getValue(operacion)}", c.tonal, c.tintaSuave)
            if (aprobada) Pildora("Facturación: ${etiquetaFacturacion(q.facturacion)}", c.tonal, c.tintaSuave)
            if (aprobada) etiquetaDocumentoFacturacion(q.facturacion?.estado, q.facturacion?.documento, q.facturacion?.tipo, q.facturacion?.receptor)?.let {
                Pildora("Documento: $it", c.tonal, c.tintaSuave)
            }
        }
        if (aprobada && notas.isEmpty() && q.pagos.isEmpty() && q.facturacion?.facturada != true) {
            Spacer(Modifier.height(10.dp))
            BotonSecundario("Deshacer aprobación", {
                vm.confirmarYFlujo(
                    "¿Deshacer la aprobación?",
                    "La cotización ${numeroCotizacion(q.numero)} vuelve a «Emitida»: podrás modificarla o registrar la aprobación de nuevo.",
                    "Deshacer aprobación",
                ) { Acciones.simple("desaprobar", it.id, it.actualizada) }
            }, habilitado = !ocupado, icono = Iconos.Deshacer)
            Text("Disponible mientras no haya pagos, nota de pedido ni factura.", style = MaterialTheme.typography.bodySmall, color = c.apagado)
        }
        if (q.estado == EstadoCotizacion.EMITIDA) {
            Spacer(Modifier.height(10.dp))
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (comercial != EstadoComercial.SEGUIMIENTO) BotonSecundario("Marcar seguimiento", {
                    vm.flujo({ Acciones.comercial(it.id, it.actualizada, "seguimiento") })
                }, Modifier.fillMaxWidth(), habilitado = !ocupado)
                BotonSecundario("Marcar rechazada", {
                    vm.confirmarYFlujo(
                        "¿Marcar como rechazada?",
                        "La cotización ${numeroCotizacion(q.numero)} queda anulada por rechazo del cliente: no se podrá aprobar ni editar y su número no se reutiliza.",
                        "Marcar rechazada",
                        peligro = true,
                    ) { Acciones.comercial(it.id, it.actualizada, "rechazada") }
                }, Modifier.fillMaxWidth(), habilitado = !ocupado, peligro = true)
            }
            Text("Los pagos se registran cuando el cliente aprueba la cotización.", style = MaterialTheme.typography.bodySmall, color = c.apagado, modifier = Modifier.padding(top = 6.dp))
        }
        if (aprobada) PagosOperacion(vm, q, saldo, ocupado, pedirVista, foco)
        if (aprobada) FacturacionOperacion(vm, q, ocupado, vistaNumero, focoNumero)
        NotasInternas(vm, q, ocupado)
    }
    reparto?.let { generar -> HojaReparto(q, generar, ocupado, vm) { reparto = null } }
    if (retroceder && previo != null) DialogoRetroceso(previo.desde, previo.hasta, { retroceder = false }) { motivo ->
        retroceder = false
        vm.flujo({ Acciones.retrocederOperacion(it.id, it.actualizada, motivo) })
    }
}

@Composable
private fun BarraProgreso(fraccion: Float) {
    val c = Neltume.colores
    val animada by animateFloatAsState(fraccion.coerceIn(0f, 1f), tween(Movimiento.TOTAL, easing = Movimiento.salida), label = "pago")
    Box(
        Modifier
            .fillMaxWidth()
            .height(8.dp)
            .clip(Radios.pildora)
            .background(c.lineaMedia)
            .semantics { progressBarRangeInfo = ProgressBarRangeInfo(fraccion, 0f..1f) },
    ) {
        Box(Modifier.fillMaxWidth(animada).fillMaxHeight().clip(Radios.pildora).background(c.verde))
    }
}


/** Calendario limitado al rango permitido (desde la aprobación hasta hoy). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SelectorFecha(actual: String, min: String?, max: String, alCerrar: () -> Unit, alElegir: (String) -> Unit) {
    val aMillis = { f: String -> LocalDate.parse(f).atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli() }
    val estado = rememberDatePickerState(
        initialSelectedDateMillis = aMillis(actual),
        selectableDates = object : SelectableDates {
            override fun isSelectableDate(utcTimeMillis: Long): Boolean {
                val dia = Instant.ofEpochMilli(utcTimeMillis).atZone(ZoneOffset.UTC).toLocalDate().toString()
                return (min == null || dia >= min) && dia <= max
            }
        },
    )
    DatePickerDialog(
        onDismissRequest = alCerrar,
        confirmButton = {
            BotonTexto("Elegir", {
                estado.selectedDateMillis?.let { alElegir(Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate().toString()) }
            })
        },
        dismissButton = { BotonTexto("Cancelar", alCerrar) },
    ) { DatePicker(estado) }
}

// --- Notas internas -------------------------------------------------------------------------------------------

@Composable
private fun NotasInternas(vm: CotizadorViewModel, q: Cotizacion, ocupado: Boolean) {
    val c = Neltume.colores
    var texto by remember(q.id) { mutableStateOf("") }
    Spacer(Modifier.height(16.dp))
    Text("Notas internas", style = MaterialTheme.typography.titleMedium, color = c.tinta)
    Spacer(Modifier.height(8.dp))
    Campo(texto, { texto = it }, "Nota interna", lineas = 2, ayuda = "Seguimiento, acuerdos o instrucciones internas", largoMaximo = 2000, habilitado = !ocupado)
    BotonSecundario("Agregar nota", {
        vm.flujo({ Acciones.comentario(it.id, it.actualizada, texto) }) { if (it) texto = "" }
    }, Modifier.padding(top = 6.dp), habilitado = texto.isNotBlank() && !ocupado)
    // Una línea por nota, como la web; en un teléfono angosto salta de línea sola.
    q.comentariosInternos.forEach { n ->
        Text("${Fechas.larga(n.fecha)} · ${n.usuario ?: "Equipo"}: ${n.texto}", Modifier.padding(top = 10.dp), style = MaterialTheme.typography.bodyMedium, color = c.tinta)
    }
}
