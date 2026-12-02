package cl.puertasneltume.cotizador.cotizar

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import cl.puertasneltume.cotizador.comun.LocalContenedor
import cl.puertasneltume.cotizador.diseno.Aviso
import cl.puertasneltume.cotizador.diseno.BotonPrincipal
import cl.puertasneltume.cotizador.diseno.BotonSecundario
import cl.puertasneltume.cotizador.diseno.Campo
import cl.puertasneltume.cotizador.diseno.ChipFiltro
import cl.puertasneltume.cotizador.diseno.Divisor
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.diseno.Radios
import cl.puertasneltume.cotizador.diseno.Rotulo
import cl.puertasneltume.cotizador.diseno.TituloSeccion
import cl.puertasneltume.cotizador.diseno.TonoAviso
import cl.puertasneltume.cotizador.nucleo.api.Acciones
import cl.puertasneltume.cotizador.nucleo.modelo.Fabrica
import cl.puertasneltume.cotizador.nucleo.modelo.ReceptorFacturacion
import cl.puertasneltume.cotizador.nucleo.modelo.TipoDocumento
import cl.puertasneltume.cotizador.nucleo.reglas.Fechas
import cl.puertasneltume.cotizador.nucleo.reglas.Limites
import cl.puertasneltume.cotizador.nucleo.reglas.NumerosCL
import cl.puertasneltume.cotizador.nucleo.reglas.correoValido
import cl.puertasneltume.cotizador.nucleo.reglas.medidaPedida
import cl.puertasneltume.cotizador.nucleo.reglas.nombreFabrica
import cl.puertasneltume.cotizador.nucleo.reglas.normalizarRut
import cl.puertasneltume.cotizador.nucleo.reglas.numeroCotizacion
import cl.puertasneltume.cotizador.nucleo.reglas.pesos
import cl.puertasneltume.cotizador.nucleo.reglas.receptorDesdeCliente
import cl.puertasneltume.cotizador.nucleo.reglas.receptorTieneContenido
import cl.puertasneltume.cotizador.cotizar.panel.errorNumeroManual
import cl.puertasneltume.cotizador.cotizar.panel.numeroEscrito
import cl.puertasneltume.cotizador.nucleo.modelo.EstadoCotizacion
import cl.puertasneltume.cotizador.nucleo.reglas.descripcionItem
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import androidx.compose.foundation.layout.width
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.layout.heightIn
import androidx.compose.ui.semantics.Role
import androidx.compose.foundation.selection.toggleable

/** Los diálogos que abre el ViewModel en medio de un flujo. */
@Composable
fun DialogosCotizador(vm: CotizadorViewModel, e: EstadoCotizador, admin: Boolean) {
    when (val d = e.dialogo) {
        is Dialogo.Confirmacion -> DialogoConfirmacion(d.titulo, d.mensaje, d.aceptar, d.detalles, d.peligro) { vm.responderConfirmacion(d, it) }
        is Dialogo.Emision -> HojaEmision(d) { d.respuesta.complete(it) }
        is Dialogo.Aprobacion -> HojaAprobacion(d) { d.respuesta.complete(it) }
        is Dialogo.Anulacion -> DialogoAnulacion(d) { d.respuesta.complete(it) }
        null -> {}
    }
}

/** Confirmación con título en serif y la acción nombrada («Emitir con los montos actualizados»). */
@Composable
fun DialogoConfirmacion(titulo: String, mensaje: String, aceptar: String, detalles: List<String> = emptyList(), peligro: Boolean = false, responder: (Boolean) -> Unit) {
    val c = Neltume.colores
    AlertDialog(
        onDismissRequest = { responder(false) },
        shape = Radios.hoja,
        containerColor = c.superficie,
        title = { Text(titulo, style = MaterialTheme.typography.headlineSmall, color = c.tinta) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(mensaje, style = MaterialTheme.typography.bodyMedium, color = c.tintaSuave)
                detalles.forEach { Text("• $it", style = MaterialTheme.typography.bodySmall, color = c.tintaSuave) }
            }
        },
        confirmButton = { BotonPrincipal(aceptar, { responder(true) }, peligro = peligro) },
        dismissButton = { BotonSecundario("Cancelar", { responder(false) }) },
    )
}

/**
 * Emitir: lo que verá el cliente (cliente, productos y medidas, total) y, en administración, el número a mano con el
 * último usado y el rango, como `FormEmision` de la web. El botón conserva «Emitir» (lo usa la prueba E2E).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun HojaEmision(d: Dialogo.Emision, responder: (Int?) -> Unit) {
    val c = Neltume.colores
    val q = d.q
    val api = LocalContenedor.current.api
    var numero by remember { mutableStateOf("") }
    var numeracion by remember { mutableStateOf<cl.puertasneltume.cotizador.nucleo.modelo.Numeracion?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(d.numeroManual) { if (d.numeroManual) numeracion = runCatching { api.numeracion() }.getOrNull() }
    val escrito = if (d.numeroManual) numeroEscrito(numero) else ""
    val fueraDeRango = errorNumeroManual(escrito, numeracion)
    val miles = { n: Int -> NumerosCL.agruparMiles(n.toString()) }
    ModalBottomSheet({ responder(CotizadorViewModel.CANCELADO) }, sheetState = rememberModalBottomSheetState(true), containerColor = c.superficie) {
        Column(
            Modifier.fillMaxWidth().imePadding().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).navigationBarsPadding().padding(bottom = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            TituloSeccion("Emitir la cotización", detalle = "Revisa los datos que verá el cliente antes de generar el documento.")
            Text(negrita("Cliente: ", q.cliente.nombre?.takeIf { it.isNotBlank() } ?: "Sin nombre"), style = MaterialTheme.typography.bodyMedium, color = c.tinta)
            if (q.montos.lineas.isNotEmpty()) {
                Rotulo("Productos y medidas")
                q.montos.lineas.forEachIndexed { i, l ->
                    Column {
                        Text(descripcionItem(q, l.indice ?: i), style = MaterialTheme.typography.bodyMedium, color = c.tinta)
                        medidaPedida(l)?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = c.apagado) }
                    }
                }
            }
            Divisor()
            Text(negrita("Total a emitir: ", pesos(q.montos.total), " (IVA incluido)."), style = MaterialTheme.typography.bodyMedium, color = c.tinta)
            q.origen?.let {
                Text(
                    negrita("Es una revisión: al emitirla, la cotización N° $it quedará ", "Reemplazada", " (se guarda para consultarla, pero ya no se podrá aprobar) y su PDF se conserva."),
                    style = MaterialTheme.typography.bodyMedium,
                    color = c.tintaSuave,
                )
            }
            val n = numeracion
            if (d.numeroManual) {
                Text(
                    "Si dejas el número vacío se asignará el siguiente número disponible${n?.let { " (N° ${miles(it.siguiente)})" } ?: ""}.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = c.tintaSuave,
                )
                Text(
                    if (n != null) negrita("Último número usado o reservado: ", "N° ${miles(n.ultimo ?: (n.siguiente - 1))}", ". Un número a mano puede ir del ${miles(n.siguiente)} al ${miles(n.tope)}.")
                    else negrita("Un número a mano debe ser mayor que el último usado o reservado y no superarlo en más de 1.000.", "", ""),
                    style = MaterialTheme.typography.bodyMedium,
                    color = c.tintaSuave,
                )
                if (escrito.isNotEmpty() && fueraDeRango == null) Text(
                    "Se emitirá como N° ${NumerosCL.agruparMiles(escrito)}: los números que se salten no se usarán después y la siguiente cotización seguirá desde el ${NumerosCL.agruparMiles(((escrito.toLongOrNull() ?: 0) + 1).toString())}.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = c.ambarTexto,
                )
                Campo(
                    numero,
                    { numero = it; error = null },
                    "Número de cotización (opcional)",
                    teclado = KeyboardType.Number,
                    error = error,
                    ayuda = "Siguiente disponible",
                    largoMaximo = 13,
                )
            } else Text("Se le asignará el siguiente número disponible.", style = MaterialTheme.typography.bodyMedium, color = c.tintaSuave)
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                BotonSecundario("Cancelar", { responder(CotizadorViewModel.CANCELADO) }, Modifier.weight(1f))
                BotonPrincipal("Emitir", {
                    if (fueraDeRango != null) error = fueraDeRango
                    else responder(escrito.toIntOrNull())
                }, Modifier.weight(1f))
            }
        }
    }
}

/** «Cliente: **Nombre**»: el tramo del medio en negrita, como el `<strong>` de la web. */
private fun negrita(antes: String, fuerte: String, despues: String = "") = buildAnnotatedString {
    append(antes)
    withStyle(SpanStyle(fontWeight = FontWeight.SemiBold)) { append(fuerte) }
    append(despues)
}

/**
 * Registrar la aprobación del cliente: despacho (opcional) y documento tributario. Con factura se piden los datos del
 * receptor, precargados del cliente o de su ficha en Clientes (por RUT).
 */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
private fun HojaAprobacion(d: Dialogo.Aprobacion, responder: (DatosAprobacion?) -> Unit) {
    val c = Neltume.colores
    val api = LocalContenedor.current.api
    val q = d.q
    val previa = q?.facturacion
    val teniaPrevio = previa?.documento != null || receptorTieneContenido(previa?.receptor)
    var direccion by remember { mutableStateOf(q?.despacho?.direccion ?: q?.cliente?.direccion ?: "") }
    var entrega by remember { mutableStateOf(q?.despacho?.entregaComprometida ?: "") }
    var transporte by remember { mutableStateOf(q?.despacho?.transporte ?: "") }
    // `estadoInicialAprobacion` de la web: con un receptor guardado, la opción es factura.
    var documento by remember { mutableStateOf(if (receptorTieneContenido(previa?.receptor)) TipoDocumento.FACTURA else previa?.documento) }
    var receptor by remember { mutableStateOf(previa?.receptor?.takeIf { receptorTieneContenido(it) } ?: q?.cliente?.let { receptorDesdeCliente(it) } ?: ReceptorFacturacion()) }
    var errores by remember { mutableStateOf(mapOf<String, String>()) }
    var tocado by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) {
        val rut = q?.cliente?.rut
        if (!teniaPrevio && rut != null) runCatching { api.clientePorRut(rut) }.getOrNull()?.let { reg ->
            if (!tocado) {
                reg.documentoHabitual?.let { documento = it }
                val base = reg.receptorFacturacion ?: ReceptorFacturacion(reg.nombre, reg.rut, reg.giro, reg.direccion, reg.comuna, reg.correo)
                receptor = ReceptorFacturacion(
                    base.razonSocial ?: q.cliente.nombre, base.rut ?: q.cliente.rut, base.giro ?: q.cliente.giro,
                    base.direccion ?: q.cliente.direccion, base.comuna ?: q.cliente.comuna, base.correo ?: reg.correo,
                )
            }
        }
    }
    fun aprobar() {
        val facturacion = when (documento) {
            TipoDocumento.FACTURA -> {
                val e = mutableMapOf<String, String>()
                receptor.rut?.takeIf { it.isNotBlank() }?.let { if (normalizarRut(it) == null) e["rut"] = "Revisa el RUT (ej. 76.543.210-3)." }
                receptor.correo?.takeIf { it.isNotBlank() }?.let { if (!correoValido(it)) e["correo"] = "Revisa el correo (ej. facturas@empresa.cl)." }
                errores = e
                if (e.isNotEmpty()) return
                buildJsonObject {
                    put("documento", "factura")
                    put("receptor", Acciones.receptorJson(receptorAGuardar(receptor)))
                }
            }
            TipoDocumento.BOLETA -> buildJsonObject {
                put("documento", "boleta")
                put("receptor", JsonNull)
            }
            null -> if (teniaPrevio) buildJsonObject {
                put("documento", JsonNull)
                put("receptor", JsonNull)
            } else null
        }
        val despacho = buildJsonObject {
            direccion.trim().takeIf { it.isNotEmpty() }?.let { put("direccion", it) }
            transporte.trim().takeIf { it.isNotEmpty() }?.let { put("transporte", it) }
            entrega.trim().takeIf { it.isNotEmpty() }?.let { put("entregaComprometida", it) }
        }
        responder(DatosAprobacion(despacho.takeIf { it.isNotEmpty() }, facturacion))
    }
    ModalBottomSheet({ responder(null) }, sheetState = rememberModalBottomSheetState(true), containerColor = c.superficie) {
        Column(
            Modifier.fillMaxWidth().imePadding().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).navigationBarsPadding().padding(bottom = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            TituloSeccion("¿Aprobar la cotización ${numeroCotizacion(d.numero)}?")
            Text("Se registrará la aprobación del cliente y la cotización quedará bloqueada para edición.", style = MaterialTheme.typography.bodyMedium, color = c.tintaSuave)
            Text("La nota de pedido se habilitará cuando registres al menos ${Limites.ANTICIPO_TEXTO} de pago.", style = MaterialTheme.typography.bodyMedium, color = c.tintaSuave)
            if (d.vencida) Aviso(
                "Esta cotización venció${d.vence?.let { " el ${Fechas.larga(it)}" } ?: ""}. Apruébala solo si el cliente aceptó los valores igualmente.",
                tono = TonoAviso.ATENCION,
            )
            Campo(direccion, { direccion = it }, "Dirección de despacho (opcional)", largoMaximo = 300)
            Campo(entrega, { entrega = it }, "Entrega comprometida (opcional)", ayuda = "Ej. semana del 15 de abril", largoMaximo = 120)
            Campo(transporte, { transporte = it }, "Transporte (opcional)", ayuda = "Retira el cliente, camión propio, Starken…", largoMaximo = 120)
            Divisor()
            Rotulo("Documento para el cliente (opcional)")
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                ChipFiltro("Aún no sabe", documento == null, { documento = null; tocado = true })
                ChipFiltro("Boleta", documento == TipoDocumento.BOLETA, { documento = TipoDocumento.BOLETA; tocado = true })
                ChipFiltro("Factura", documento == TipoDocumento.FACTURA, { documento = TipoDocumento.FACTURA; tocado = true })
            }
            Text(
                when (documento) {
                    null -> "Lo puedes definir después al registrar pagos o facturar."
                    TipoDocumento.BOLETA -> "No necesita datos de receptor."
                    TipoDocumento.FACTURA -> "Anota a quién se factura para tener los datos a mano."
                },
                style = MaterialTheme.typography.bodySmall,
                color = c.apagado,
            )
            if (documento == TipoDocumento.FACTURA) CamposReceptor(
                receptor, errores,
                nota = "Comuna y correo son opcionales. Si aún falta algún dato obligatorio (*), podrás completarlo antes de marcarla como facturada.",
            ) { receptor = it; tocado = true }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                BotonSecundario("Cancelar", { responder(null) }, Modifier.weight(1f))
                BotonPrincipal(if (d.vencida) "Registrar aprobación de todos modos" else "Registrar aprobación", ::aprobar, Modifier.weight(1f), icono = cl.puertasneltume.cotizador.diseno.Iconos.Check)
            }
        }
    }
}

/** RUT normalizado («12.345.678-5») y textos recortados al guardar, como `editableAReceptor` de la web. */
fun receptorAGuardar(r: ReceptorFacturacion) = ReceptorFacturacion(
    razonSocial = r.razonSocial?.trim()?.ifEmpty { null },
    rut = r.rut?.let { normalizarRut(it) ?: it.trim().ifEmpty { null } },
    giro = r.giro?.trim()?.ifEmpty { null },
    direccion = r.direccion?.trim()?.ifEmpty { null },
    comuna = r.comuna?.trim()?.ifEmpty { null },
    correo = r.correo?.trim()?.ifEmpty { null },
)

/** Datos del receptor de la factura, con los rótulos y la nota de `ReceptorFacturacionCampos` (web). */
@Composable
fun CamposReceptor(
    r: ReceptorFacturacion,
    errores: Map<String, String>,
    nota: String? = "Comuna y correo son opcionales. La factura se emite fuera de esta app.",
    alCambiar: (ReceptorFacturacion) -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Campo(r.razonSocial ?: "", { alCambiar(r.copy(razonSocial = it)) }, "Razón social *", ayuda = "Ej. Constructora Lingue SpA", mayusculas = KeyboardCapitalization.Words, largoMaximo = 300)
        Campo(r.rut ?: "", { alCambiar(r.copy(rut = it)) }, "RUT *", error = errores["rut"], ayuda = "76.543.210-3", mayusculas = KeyboardCapitalization.Characters, largoMaximo = 20)
        Campo(r.giro ?: "", { alCambiar(r.copy(giro = it)) }, "Giro *", ayuda = "Ej. Construcción de obras", largoMaximo = 300)
        Campo(r.direccion ?: "", { alCambiar(r.copy(direccion = it)) }, "Dirección *", ayuda = "Ej. Camino Villarrica Km 4", largoMaximo = 300)
        Campo(r.comuna ?: "", { alCambiar(r.copy(comuna = it)) }, "Comuna (opcional)", ayuda = "Ej. Pucón", mayusculas = KeyboardCapitalization.Words, largoMaximo = 300)
        Campo(r.correo ?: "", { alCambiar(r.copy(correo = it)) }, "Correo para factura (opcional)", error = errores["correo"], ayuda = "facturas@empresa.cl", teclado = KeyboardType.Email, largoMaximo = 300)
        nota?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = Neltume.colores.apagado) }
    }
}

/** Anular: definitivo; advierte lo pagado (anular no devuelve pagos) y pide marcar que se entiende (`FormAnulacion`). */
@Composable
private fun DialogoAnulacion(d: Dialogo.Anulacion, responder: (String?) -> Unit) {
    val c = Neltume.colores
    var motivo by remember { mutableStateOf("") }
    var entendido by remember { mutableStateOf(false) }
    AlertDialog(
        onDismissRequest = { responder(null) },
        shape = Radios.hoja,
        containerColor = c.superficie,
        title = { Text("Anular la cotización ${numeroCotizacion(d.q.numero)}", style = MaterialTheme.typography.headlineSmall, color = c.tinta) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    negrita("", "La anulación es definitiva y no se puede deshacer.", " La cotización dejará de ser válida y no podrá aprobarse ni editarse; su número no se reutiliza."),
                    style = MaterialTheme.typography.bodyMedium,
                    color = c.tintaSuave,
                )
                if (d.q.estado == EstadoCotizacion.APROBADA)
                    Text("La nota de pedido de fábrica asociada también quedará marcada como anulada.", style = MaterialTheme.typography.bodyMedium, color = c.tintaSuave)
                if (d.pagado > 0) Aviso("Tiene ${pesos(d.pagado)} pagado; anular no lo devuelve. La devolución se gestiona aparte y el monto queda anotado en la actividad.", tono = TonoAviso.ATENCION)
                Text("Si necesitas cambiarla, puedes duplicarla antes o después de anular.", style = MaterialTheme.typography.bodyMedium, color = c.tintaSuave)
                Campo(motivo, { motivo = it }, "Motivo (opcional)", lineas = 2, largoMaximo = Limites.LARGO_MOTIVO)
                FilaCasilla("Entiendo que la anulación no se puede deshacer.", entendido, c.peligro) { entendido = it }
            }
        },
        confirmButton = {
            BotonPrincipal("Anular cotización", { responder(motivo.trim().ifEmpty { CotizadorViewModel.SIN_MOTIVO }) }, habilitado = entendido, peligro = true)
        },
        dismissButton = { BotonSecundario("Cancelar", { responder(null) }) },
    )
}

/** Casilla con su texto: toda la fila responde al toque (no solo el cuadrito) y TalkBack la lee como una casilla. */
@Composable
private fun FilaCasilla(texto: String, marcada: Boolean, color: androidx.compose.ui.graphics.Color, alCambiar: (Boolean) -> Unit) {
    val c = Neltume.colores
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .clip(Radios.md)
            .toggleable(marcada, role = Role.Checkbox, onValueChange = alCambiar),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Checkbox(marcada, onCheckedChange = null, colors = CheckboxDefaults.colors(checkedColor = color))
        Spacer(Modifier.width(10.dp))
        Text(texto, style = MaterialTheme.typography.bodyMedium, color = c.tinta)
    }
}
