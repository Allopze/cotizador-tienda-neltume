package cl.puertasneltume.cotizador.despachos

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import cl.puertasneltume.cotizador.comun.LocalNavegador
import cl.puertasneltume.cotizador.cotizar.CampoTransportista
import cl.puertasneltume.cotizador.cotizar.CamposLogistica
import cl.puertasneltume.cotizador.cotizar.ListaTransportistas
import cl.puertasneltume.cotizador.cotizar.operacion.CamposReceptorFacturacion
import cl.puertasneltume.cotizador.cotizar.operacion.ResumenReceptor
import cl.puertasneltume.cotizador.cotizar.tituloDocumento
import cl.puertasneltume.cotizador.diseno.BotonPrincipal
import cl.puertasneltume.cotizador.diseno.BotonSecundario
import cl.puertasneltume.cotizador.diseno.BotonTexto
import cl.puertasneltume.cotizador.diseno.Campo
import cl.puertasneltume.cotizador.diseno.ChipFiltro
import cl.puertasneltume.cotizador.diseno.Dato
import cl.puertasneltume.cotizador.diseno.Iconos
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.diseno.Rotulo
import cl.puertasneltume.cotizador.navegacion.Ruta
import cl.puertasneltume.cotizador.nucleo.api.Acciones
import cl.puertasneltume.cotizador.nucleo.modelo.Cotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.EstadoOperativo
import cl.puertasneltume.cotizador.nucleo.modelo.FilaDespacho
import cl.puertasneltume.cotizador.nucleo.modelo.ReceptorFacturacion
import cl.puertasneltume.cotizador.nucleo.modelo.TipoDocumento
import cl.puertasneltume.cotizador.nucleo.reglas.Fechas
import cl.puertasneltume.cotizador.nucleo.reglas.despachoEditable
import cl.puertasneltume.cotizador.nucleo.reglas.mismosReceptores
import cl.puertasneltume.cotizador.nucleo.reglas.receptorAGuardar
import cl.puertasneltume.cotizador.nucleo.reglas.receptorDesdeCliente
import cl.puertasneltume.cotizador.nucleo.reglas.validarReceptor
import cl.puertasneltume.cotizador.nucleo.reglas.textoFacturada
import cl.puertasneltume.cotizador.nucleo.reglas.textoNotaFila

// Bloques de la ficha de un pedido en Despachos. Cada acción va con la versión de la fila y, al terminar, se relee
// solo esa fila; los errores del servidor se muestran tal cual.

private typealias Avisar = (String, Boolean) -> Unit

/**
 * Despacho: dirección, destino, transportista y entrega mientras el despacho sea editable (`despachoEditable` con la
 * cotización del detalle); después, solo se leen. Debajo, la logística (fecha programada, guía y seguimiento), que se
 * edita también después de despachar y hasta completar el pedido.
 */
@Composable
internal fun FichaDespacho(f: FilaDespacho, q: Cotizacion?, ocupado: Boolean, vm: DespachosViewModel, transportistas: ListaTransportistas, avisar: Avisar) {
    val d = f.despacho
    val editable = q != null && despachoEditable(q)
    var direccion by remember(f.actualizada) { mutableStateOf(d.direccion ?: "") }
    var destino by remember(f.actualizada) { mutableStateOf(d.destino ?: "") }
    var transporte by remember(f.actualizada) { mutableStateOf(d.transporte ?: "") }
    var entrega by remember(f.actualizada) { mutableStateOf(d.entregaComprometida ?: "") }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        TituloBloque("Despacho")
        if (editable) {
            Campo(direccion, { direccion = it }, "Dirección", habilitado = !ocupado, largoMaximo = 300)
            Campo(destino, { destino = it }, "Destino", habilitado = !ocupado, largoMaximo = 300, mayusculas = KeyboardCapitalization.Words)
            CampoTransportista(transporte, { transporte = it }, transportistas, !ocupado, clave = f.id)
            Campo(entrega, { entrega = it }, "Entrega comprometida", habilitado = !ocupado, largoMaximo = 120)
            BotonPrincipal("Guardar", {
                val cambios = listOf(direccion to d.direccion, destino to d.destino, transporte to d.transporte, entrega to d.entregaComprometida)
                    .any { (a, b) -> a.trim() != (b ?: "").trim() }
                if (!cambios) avisar("No hay cambios que guardar.", false)
                else vm.accion({ Acciones.despacho(it.id, it.actualizada, Acciones.despachoJson(direccion, transporte, entrega, destino)) }, avisar, "Despacho actualizado.")
            }, Modifier.fillMaxWidth().testTag("guardar-despacho"), habilitado = !ocupado)
        } else {
            Dato("Dirección", textoDireccion(d))
            d.destino?.takeIf { it.isNotBlank() }?.let { Dato("Destino", it) }
            Dato("Transportista", textoTransporte(d))
            d.entregaComprometida?.takeIf { it.isNotBlank() }?.let { Dato("Entrega comprometida", it) }
            if (q != null) Text(
                "El despacho ya salió: la dirección, el destino y el transportista no se cambian.",
                style = MaterialTheme.typography.bodySmall,
                color = Neltume.colores.apagado,
            )
        }
        CamposLogistica(d, f.estadoOperativo != EstadoOperativo.COMPLETADA, ocupado) { l ->
            vm.accion({ Acciones.logisticaDespacho(it.id, it.actualizada, it.despacho, l) }, avisar, "Logística guardada.")
        }
    }
}

/**
 * Facturación: el documento que pidió el cliente y su receptor (`datos_facturacion`) mientras está pendiente, con los
 * mismos campos del seguimiento de la cotización; sin receptor guardado, parte con los datos del cliente, como la web.
 * Ya facturada, solo se lee: «Facturada N° …» y el receptor guardado.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun FichaFacturacion(f: FilaDespacho, q: Cotizacion?, ocupado: Boolean, vm: DespachosViewModel, avisar: Avisar) {
    val c = Neltume.colores
    val fac = f.facturacion
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        TituloBloque("Facturación")
        if (fac.estado == "facturada") {
            Text("La facturación ya se registró: sus datos no se cambian.", style = MaterialTheme.typography.bodySmall, color = c.apagado)
            textoFacturada(fac)?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = c.tinta) }
            fac.receptor?.let { ResumenReceptor(it) }
            return@Column
        }
        // Se vuelve a armar con cada versión y cuando llega la cotización (sus datos de cliente precargan el receptor).
        key(f.actualizada, q != null) {
            var documento by remember { mutableStateOf(fac.documento) }
            var receptor by remember { mutableStateOf(fac.receptor ?: q?.let { receptorDesdeCliente(it.cliente) } ?: ReceptorFacturacion()) }
            var errores by remember { mutableStateOf(mapOf<String, String>()) }
            // `hayCambios` de facturacion-despacho.tsx: otro documento o, en una factura, otro receptor.
            val cambios = fac.documento != documento ||
                (documento == TipoDocumento.FACTURA && !mismosReceptores(fac.receptor, receptorAGuardar(receptor)))
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf(null to "Aún no sabe", TipoDocumento.BOLETA to "Boleta", TipoDocumento.FACTURA to "Factura").forEach { (valor, texto) ->
                    ChipFiltro(texto, documento == valor, { if (!ocupado) { documento = valor; errores = emptyMap() } })
                }
            }
            if (documento == TipoDocumento.FACTURA) CamposReceptorFacturacion(receptor, errores, habilitado = !ocupado) {
                receptor = it
                if (errores.isNotEmpty()) errores = validarReceptor(it)
            }
            // Como la web: el botón aparece solo con algo que guardar, con «Cambios sin guardar» debajo.
            if (cambios) {
                BotonPrincipal("Guardar datos de facturación", {
                    val validacion = if (documento == TipoDocumento.FACTURA) validarReceptor(receptor) else emptyMap()
                    errores = validacion
                    if (validacion.isEmpty()) vm.accion({
                        Acciones.datosFacturacion(it.id, it.actualizada, documento, if (documento == TipoDocumento.FACTURA) receptorAGuardar(receptor) else null)
                    }, avisar)
                }, Modifier.fillMaxWidth(), habilitado = !ocupado)
                Text("Cambios sin guardar", style = MaterialTheme.typography.bodySmall, color = c.ambarTexto)
            }
        }
    }
}

/** Notas de pedido vigentes: «NP 577 · Panguipulli», su etapa y «Ver PDF». */
@Composable
internal fun FichaNotas(f: FilaDespacho) {
    val c = Neltume.colores
    val navegador = LocalNavegador.current
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        TituloBloque("Notas de pedido")
        f.notas.forEach { n ->
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(textoNotaFila(n), style = MaterialTheme.typography.titleSmall, color = c.tinta)
                    Text(etapaNota(n), style = MaterialTheme.typography.bodySmall, color = c.apagado)
                }
                if (n.pdf.isNotBlank()) BotonTexto("Ver PDF", { navegador.empujar(Ruta.Documento(n.pdf, tituloDocumento(n.pdf), false)) }, icono = Iconos.Archivo)
            }
        }
    }
}

/** Comentarios internos: el campo para agregar uno y los últimos (del detalle de la cotización). */
@Composable
internal fun FichaComentarios(f: FilaDespacho, q: Cotizacion?, ocupado: Boolean, vm: DespachosViewModel, avisar: Avisar) {
    val c = Neltume.colores
    var texto by remember(f.id) { mutableStateOf("") }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        TituloBloque("Comentarios internos")
        Campo(texto, { texto = it }, "Comentario interno", lineas = 2, largoMaximo = 2000, habilitado = !ocupado, placeholder = "Escribe un comentario interno")
        BotonSecundario("Agregar comentario", {
            vm.accion({ Acciones.comentario(it.id, it.actualizada, texto) }, avisar) { ok -> if (ok) texto = "" }
        }, habilitado = texto.isNotBlank() && !ocupado)
        val comentarios = q?.comentariosInternos.orEmpty().takeLast(5).reversed()
        if (q != null && comentarios.isEmpty()) Rotulo("Sin comentarios.")
        comentarios.forEach { n ->
            Text("${Fechas.larga(n.fecha)} · ${n.usuario ?: "Equipo"}: ${n.texto}", style = MaterialTheme.typography.bodyMedium, color = c.tinta)
        }
    }
}
