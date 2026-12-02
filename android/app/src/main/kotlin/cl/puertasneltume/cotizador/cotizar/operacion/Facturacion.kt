package cl.puertasneltume.cotizador.cotizar.operacion

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.platform.LocalClipboard
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import cl.puertasneltume.cotizador.comun.LocalAvisos
import cl.puertasneltume.cotizador.comun.LocalContenedor
import cl.puertasneltume.cotizador.comun.copiar
import cl.puertasneltume.cotizador.cotizar.CotizadorViewModel
import cl.puertasneltume.cotizador.cotizar.SelectorFecha
import cl.puertasneltume.cotizador.diseno.Aviso
import cl.puertasneltume.cotizador.diseno.BotonPrincipal
import cl.puertasneltume.cotizador.diseno.BotonSecundario
import cl.puertasneltume.cotizador.diseno.BotonTexto
import cl.puertasneltume.cotizador.diseno.Campo
import cl.puertasneltume.cotizador.diseno.ChipFiltro
import cl.puertasneltume.cotizador.diseno.Divisor
import cl.puertasneltume.cotizador.diseno.Iconos
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.diseno.Rotulo
import cl.puertasneltume.cotizador.diseno.TonoAviso
import cl.puertasneltume.cotizador.nucleo.api.Acciones
import cl.puertasneltume.cotizador.nucleo.modelo.Cotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.ReceptorFacturacion
import cl.puertasneltume.cotizador.nucleo.modelo.TipoDocumento
import cl.puertasneltume.cotizador.nucleo.reglas.Fechas
import cl.puertasneltume.cotizador.nucleo.reglas.etiquetaFacturacion
import cl.puertasneltume.cotizador.nucleo.reglas.faltanDatosFactura
import cl.puertasneltume.cotizador.nucleo.reglas.rangoFechaOperacion
import cl.puertasneltume.cotizador.nucleo.reglas.combinarReceptorConRegistro
import cl.puertasneltume.cotizador.nucleo.reglas.mismosReceptores
import cl.puertasneltume.cotizador.nucleo.reglas.receptorAGuardar
import cl.puertasneltume.cotizador.nucleo.reglas.receptorDesdeCliente
import cl.puertasneltume.cotizador.nucleo.reglas.receptorTieneContenido
import cl.puertasneltume.cotizador.nucleo.reglas.textoCopiarFactura
import cl.puertasneltume.cotizador.nucleo.reglas.validarReceptor
import kotlinx.coroutines.launch

/** Rótulo del documento: «Factura» o «Boleta». */
private fun nombreDocumento(t: TipoDocumento) = if (t == TipoDocumento.BOLETA) "Boleta" else "Factura"

/**
 * Lo que dice la sección de facturación con un borrador (facturacion-operacion.tsx): si hay cambios sin guardar, qué
 * falta para facturar y si se puede marcar como facturada.
 */
internal data class EstadoFacturacion(
    val cambios: Boolean,
    val faltantes: List<String>,
    val avisoFaltantes: Boolean,
    val faltaReceptor: Boolean,
    val copiable: Boolean,
)

internal fun estadoFacturacion(
    guardadoDocumento: TipoDocumento?,
    guardado: ReceptorFacturacion?,
    documento: TipoDocumento?,
    receptor: ReceptorFacturacion,
    tipo: TipoDocumento,
): EstadoFacturacion {
    val borrador = receptorAGuardar(receptor)
    val factura = documento == TipoDocumento.FACTURA
    val cambios = guardadoDocumento != documento ||
        (if (factura) !mismosReceptores(guardado, borrador) else receptorTieneContenido(guardado))
    val faltanGuardados = faltanDatosFactura(guardado)
    val faltanBorrador = faltanDatosFactura(borrador)
    return EstadoFacturacion(
        cambios = cambios,
        faltantes = if (factura) faltanBorrador else faltanGuardados,
        avisoFaltantes = (factura || tipo == TipoDocumento.FACTURA) && (faltanGuardados.isNotEmpty() || faltanBorrador.isNotEmpty()),
        faltaReceptor = tipo == TipoDocumento.FACTURA && (faltanGuardados.isNotEmpty() || cambios),
        copiable = factura && receptorTieneContenido(borrador),
    )
}

/**
 * Facturación en el seguimiento: el documento que pidió el cliente, su receptor, la copia para el facturador y el
 * registro de la factura o boleta emitida. El borrador se reinicia cuando cambia lo guardado.
 */
@Composable
internal fun FacturacionOperacion(
    vm: CotizadorViewModel,
    q: Cotizacion,
    ocupado: Boolean,
    pedirVistaNumero: BringIntoViewRequester,
    focoNumero: FocusRequester,
) {
    val f = q.facturacion
    Spacer(Modifier.height(16.dp))
    Text("Facturación", style = MaterialTheme.typography.titleMedium, color = Neltume.colores.tinta)
    key(q.id, f?.estado, f?.documento, f?.receptor) {
        if (f?.facturada == true) Facturada(vm, q, ocupado) else Pendiente(vm, q, ocupado, pedirVistaNumero, focoNumero)
    }
}

/** Copia el receptor al portapapeles y lo avisa. */
@Composable
private fun copiarReceptor(): (ReceptorFacturacion?) -> Unit {
    val avisos = LocalAvisos.current
    val portapapeles = LocalClipboard.current
    val contexto = LocalContext.current
    val alcance = rememberCoroutineScope()
    return { r ->
        val texto = textoCopiarFactura(r)
        if (texto.isNotEmpty()) alcance.launch {
            copiar(portapapeles, contexto, texto)
            avisos.mostrar("Datos copiados para facturar.")
        }
    }
}

@Composable
private fun Facturada(vm: CotizadorViewModel, q: Cotizacion, ocupado: Boolean) {
    val f = q.facturacion ?: return
    val copiarDatos = copiarReceptor()
    Column(Modifier.padding(top = 8.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text("${etiquetaFacturacion(f)}${f.fecha?.let { " · ${Fechas.larga(it)}" } ?: ""}", style = MaterialTheme.typography.bodyMedium, color = Neltume.colores.verde)
        BotonSecundario("Volver a pendiente", { vm.flujo({ Acciones.facturacion(it.id, it.actualizada, "pendiente") }) }, habilitado = !ocupado)
        val receptor = f.receptor
        if (receptor != null && receptorTieneContenido(receptor)) {
            ResumenReceptor(receptor)
            BotonTexto("Copiar datos para facturar", { copiarDatos(receptor) }, icono = Iconos.Copiar, habilitado = !ocupado)
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Pendiente(
    vm: CotizadorViewModel,
    q: Cotizacion,
    ocupado: Boolean,
    pedirVistaNumero: BringIntoViewRequester,
    focoNumero: FocusRequester,
) {
    val c = Neltume.colores
    val api = LocalContenedor.current.api
    val copiarDatos = copiarReceptor()
    val f = q.facturacion
    val guardado = f?.receptor
    val rango = rangoFechaOperacion(q.fechaAprobacion)
    var documento by remember { mutableStateOf(f?.documento) }
    var receptor by remember { mutableStateOf(guardado ?: receptorDesdeCliente(q.cliente)) }
    var errores by remember { mutableStateOf(mapOf<String, String>()) }
    var tipo by remember { mutableStateOf(if (f?.documento == TipoDocumento.BOLETA) TipoDocumento.BOLETA else TipoDocumento.FACTURA) }
    var numero by remember { mutableStateOf("") }
    var fecha by remember { mutableStateOf(rango.max) }
    var calendario by remember { mutableStateOf(false) }
    var tocoDocumento by remember { mutableStateOf(false) }
    var tocoReceptor by remember { mutableStateOf(false) }
    var tocoTipo by remember { mutableStateOf(false) }

    // Sin preferencia ni receptor guardados, se precarga el documento habitual y el receptor de la ficha del cliente.
    val rut = q.cliente.rut
    LaunchedEffect(rut) {
        if (f?.documento != null || receptorTieneContenido(guardado) || rut.isNullOrBlank()) return@LaunchedEffect
        val registro = runCatching { api.clientePorRut(rut) }.getOrNull() ?: return@LaunchedEffect
        if (!tocoDocumento) registro.documentoHabitual?.let {
            documento = it
            if (!tocoTipo) tipo = it
        }
        if (!tocoReceptor) receptor = combinarReceptorConRegistro(q.cliente, registro)
    }

    val e = estadoFacturacion(f?.documento, guardado, documento, receptor, tipo)
    Column(Modifier.padding(top = 8.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Rotulo("Documento pedido por el cliente")
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf(null to "Aún no sabe", TipoDocumento.BOLETA to "Boleta", TipoDocumento.FACTURA to "Factura").forEach { (valor, texto) ->
                ChipFiltro(texto, documento == valor, {
                    if (!ocupado) {
                        tocoDocumento = true
                        documento = valor
                        errores = emptyMap()
                        if (valor != null) {
                            tocoTipo = true
                            tipo = valor
                        }
                    }
                })
            }
        }
        if (documento == TipoDocumento.FACTURA) CamposReceptorFacturacion(receptor, errores, habilitado = !ocupado) {
            tocoReceptor = true
            receptor = it
            if (errores.isNotEmpty()) errores = validarReceptor(it)
        }
        if (e.avisoFaltantes) Aviso(
            "Faltan datos para facturar${if (e.faltantes.isNotEmpty()) ": ${e.faltantes.joinToString(", ")}." else ": guarda los datos del receptor para poder emitir factura."}",
            tono = TonoAviso.ATENCION,
            accion = if (documento != TipoDocumento.FACTURA) ({
                BotonTexto("Completar datos", {
                    tocoDocumento = true
                    documento = TipoDocumento.FACTURA
                }, habilitado = !ocupado)
            }) else null,
        )
        if (e.cambios || e.copiable) FlowRow(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
            itemVerticalAlignment = Alignment.CenterVertically,
        ) {
            val guardar = {
                val validacion = if (documento == TipoDocumento.FACTURA) validarReceptor(receptor) else emptyMap()
                errores = validacion
                if (validacion.isEmpty()) vm.flujo({
                    Acciones.datosFacturacion(it.id, it.actualizada, documento, if (documento == TipoDocumento.FACTURA) receptorAGuardar(receptor) else null)
                })
            }
            if (e.cambios) BotonPrincipal("Guardar datos de facturación", guardar, habilitado = !ocupado)
            else BotonSecundario("Guardar datos de facturación", guardar, habilitado = false)
            if (e.copiable) BotonTexto("Copiar datos para facturar", { copiarDatos(receptorAGuardar(receptor)) }, icono = Iconos.Copiar, habilitado = !ocupado)
            if (e.cambios) Text("Cambios sin guardar", style = MaterialTheme.typography.bodySmall, color = c.ambarTexto)
        }
        Divisor()
        Rotulo("Documento emitido")
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf(TipoDocumento.FACTURA, TipoDocumento.BOLETA).forEach { t ->
                ChipFiltro(nombreDocumento(t), tipo == t, {
                    if (!ocupado) {
                        tocoTipo = true
                        tipo = t
                    }
                })
            }
        }
        Campo(
            numero, { numero = it }, "N° o identificador externo",
            Modifier.bringIntoViewRequester(pedirVistaNumero),
            ayuda = "Ej. 1234", habilitado = !ocupado, largoMaximo = 120, foco = focoNumero,
        )
        Column {
            Rotulo("Fecha de emisión")
            BotonSecundario(Fechas.chilena(fecha), { calendario = true }, Modifier.padding(top = 4.dp), icono = Iconos.Calendario, habilitado = !ocupado)
        }
        BotonSecundario("Marcar como facturada", {
            val pedida = f?.documento
            val cuerpo = { it: Cotizacion -> Acciones.facturacion(it.id, it.actualizada, "facturada", tipo, numero.trim().ifEmpty { null }, fecha) }
            if (pedida != null && pedida != tipo) {
                val elegida = nombreDocumento(tipo)
                vm.confirmarYFlujo(
                    "¿Marcar como $elegida?",
                    "El cliente había pedido ${nombreDocumento(pedida)}, pero vas a registrar una $elegida.",
                    "Sí, marcar como $elegida",
                    exito = "Facturación registrada.",
                    cuerpo = cuerpo,
                )
            } else vm.flujo(cuerpo, "Facturación registrada.") { if (it) numero = "" }
        }, Modifier.fillMaxWidth(), icono = Iconos.Recibo, habilitado = !ocupado && !e.faltaReceptor)
        if (e.faltaReceptor) Text(
            "Completa y guarda los datos obligatorios del receptor para marcar como Factura, o selecciona Boleta.",
            style = MaterialTheme.typography.bodySmall,
            color = c.apagado,
        )
    }
    if (calendario) SelectorFecha(fecha, rango.min, rango.max, { calendario = false }) { fecha = it; calendario = false }
}
