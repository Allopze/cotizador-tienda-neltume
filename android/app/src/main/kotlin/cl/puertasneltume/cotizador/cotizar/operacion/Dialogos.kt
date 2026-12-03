package cl.puertasneltume.cotizador.cotizar.operacion

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import cl.puertasneltume.cotizador.cotizar.CotizadorViewModel
import cl.puertasneltume.cotizador.diseno.Aviso
import cl.puertasneltume.cotizador.diseno.BotonPrincipal
import cl.puertasneltume.cotizador.diseno.BotonSecundario
import cl.puertasneltume.cotizador.diseno.Campo
import cl.puertasneltume.cotizador.diseno.ChipFiltro
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.diseno.Radios
import cl.puertasneltume.cotizador.diseno.TituloSeccion
import cl.puertasneltume.cotizador.diseno.TonoAviso
import cl.puertasneltume.cotizador.nucleo.api.Acciones
import cl.puertasneltume.cotizador.nucleo.modelo.Cotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.EstadoOperativo
import cl.puertasneltume.cotizador.nucleo.modelo.Fabrica
import cl.puertasneltume.cotizador.nucleo.modelo.Pago
import cl.puertasneltume.cotizador.nucleo.reglas.exigeReceptor
import cl.puertasneltume.cotizador.nucleo.reglas.receptorCompleto
import cl.puertasneltume.cotizador.nucleo.reglas.FABRICAS
import cl.puertasneltume.cotizador.nucleo.reglas.Fechas
import cl.puertasneltume.cotizador.nucleo.reglas.Limites
import cl.puertasneltume.cotizador.nucleo.reglas.anticipoMinimo
import cl.puertasneltume.cotizador.nucleo.reglas.descripcionLinea
import cl.puertasneltume.cotizador.nucleo.reglas.esLibre
import cl.puertasneltume.cotizador.nucleo.reglas.nombreFabrica
import cl.puertasneltume.cotizador.nucleo.reglas.nombreProducto
import cl.puertasneltume.cotizador.nucleo.reglas.pesos
import cl.puertasneltume.cotizador.nucleo.reglas.plural
import cl.puertasneltume.cotizador.nucleo.reglas.productosFabrica
import cl.puertasneltume.cotizador.nucleo.reglas.totalPagado

/**
 * Pide un motivo antes de una acción que queda en la actividad. Uno obligatorio vacío no cierra el diálogo: dice por
 * qué falta. El largo es el que acepta el servidor (`Limites.LARGO_MOTIVO`).
 */
@Composable
internal fun DialogoMotivo(
    titulo: String,
    mensaje: String,
    advertencia: String?,
    aceptar: String,
    obligatorio: Boolean,
    ejemplo: String?,
    peligro: Boolean,
    alCerrar: () -> Unit,
    alAceptar: (String?) -> Unit,
) {
    val c = Neltume.colores
    var motivo by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    AlertDialog(
        onDismissRequest = alCerrar,
        shape = Radios.hoja,
        containerColor = c.superficie,
        title = { Text(titulo, style = MaterialTheme.typography.headlineSmall, color = c.tinta) },
        text = { CuerpoMotivo(mensaje, advertencia, obligatorio, ejemplo, motivo, error) { motivo = it; error = null } },
        confirmButton = {
            BotonPrincipal(aceptar, {
                val texto = motivo.trim()
                if (obligatorio && texto.isEmpty()) error = "Escribe el motivo: queda registrado en la actividad."
                else alAceptar(texto.ifEmpty { null })
            }, peligro = peligro)
        },
        dismissButton = { BotonSecundario("Cancelar", alCerrar) },
    )
}

/** Mensaje, advertencia y campo del motivo: el cuerpo de `DialogoMotivo`. */
@Composable
internal fun CuerpoMotivo(
    mensaje: String,
    advertencia: String?,
    obligatorio: Boolean,
    ejemplo: String?,
    motivo: String,
    error: String?,
    alCambiar: (String) -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(mensaje, style = MaterialTheme.typography.bodyMedium, color = Neltume.colores.tintaSuave)
        advertencia?.let { Aviso(it, tono = TonoAviso.ATENCION) }
        Campo(
            motivo, alCambiar, if (obligatorio) "Motivo" else "Motivo (opcional)",
            error = error, ayuda = ejemplo, lineas = 2, largoMaximo = Limites.LARGO_MOTIVO,
        )
    }
}

/** Volver un paso de la operación (`useRetroceso`): el motivo es obligatorio y queda en la actividad. */
@Composable
internal fun DialogoRetroceso(desde: String, hasta: String, alCerrar: () -> Unit, alAceptar: (String) -> Unit) =
    DialogoMotivo(
        "Volver al paso anterior",
        "La operación vuelve de «$desde» a «$hasta». El cambio y su motivo quedan en la actividad.",
        null,
        "Volver al paso anterior",
        obligatorio = true,
        ejemplo = "Ej. se marcó por error",
        peligro = false,
        alCerrar = alCerrar,
    ) { alAceptar(it ?: "") }

/**
 * Lo que conviene leer antes de anular un pago: con la nota ya generada, quedar bajo el anticipo frena la producción
 * hasta volver a registrarlo (cotizador.tsx, `anularPago`). null si no frena nada.
 */
internal fun avisoAnularPago(q: Cotizacion, p: Pago): String? {
    val restante = totalPagado(q) - p.monto
    val minimo = anticipoMinimo(q.montos.total)
    val frena = q.notas.isNotEmpty() &&
        q.estadoOperativo in setOf(EstadoOperativo.PEDIDO_GENERADO, EstadoOperativo.EN_PRODUCCION) && restante < minimo
    if (!frena) return null
    val notas = if (q.notas.size > 1) "Las notas de pedido ya están generadas" else "La nota de pedido ya está generada"
    val paso = if (q.estadoOperativo == EstadoOperativo.PEDIDO_GENERADO) "iniciarse" else "terminarse"
    return "$notas y quedarían ${pesos(restante)} pagados, menos del ${Limites.ANTICIPO_TEXTO} (${pesos(minimo)}): la producción no podrá $paso hasta volver a registrar el anticipo."
}

/** Anular un pago registrado por error (`useAnulacionPago`): motivo opcional; el monto vuelve al saldo. */
@Composable
internal fun DialogoAnulacionPago(q: Cotizacion, p: Pago, alCerrar: () -> Unit, alAceptar: (String?) -> Unit) =
    DialogoMotivo(
        "Anular el pago",
        "Se quitará el pago de ${pesos(p.monto)} del ${Fechas.larga(p.fecha)} y ese monto volverá al saldo pendiente. Queda registrado en la actividad.",
        avisoAnularPago(q, p),
        "Anular pago",
        obligatorio = false,
        ejemplo = "Ej. monto mal ingresado",
        peligro = true,
        alCerrar = alCerrar,
        alAceptar = alAceptar,
    )

/**
 * El reparto en vivo (`FormReparto`): cuántas notas se generarán y con cuántos ítems cada una, o que ningún ítem
 * tiene fábrica todavía.
 */
internal fun resumenReparto(fabricas: List<Fabrica?>, generar: Boolean): String {
    val porFabrica = FABRICAS.map { f -> f to fabricas.count { it == f } }.filter { it.second > 0 }
    val sin = fabricas.count { it == null }
    if (porFabrica.isEmpty()) return "Ningún ítem tiene fábrica todavía."
    val inicio = when {
        !generar -> ""
        porFabrica.size > 1 -> "Se generarán ${porFabrica.size} notas: "
        else -> "Se generará 1 nota: "
    }
    val partes = porFabrica.joinToString(" · ") { (f, n) -> "${nombreFabrica[f]}, ${plural(n, "ítem")}" }
    return "$inicio$partes${if (sin > 0) " · sin fábrica: ${plural(sin, "ítem")}" else ""}"
}

/** Elegir la fábrica de cada ítem; con `generar`, además se generan las notas (una por fábrica). */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
internal fun HojaReparto(q: Cotizacion, generar: Boolean, ocupado: Boolean, vm: CotizadorViewModel, alCerrar: () -> Unit) {
    val c = Neltume.colores
    val lineas = q.montos.lineas.filter { it.indice != null && !esLibre(q.solicitudes.getOrNull(it.indice!!)) }
    var elegidas by remember { mutableStateOf(lineas.associate { it.indice!! to q.solicitudes[it.indice!!].fabrica }) }
    var error by remember { mutableStateOf<String?>(null) }
    val varias = FABRICAS.count { f -> elegidas.values.any { it == f } } > 1
    ModalBottomSheet(alCerrar, sheetState = rememberModalBottomSheetState(true), containerColor = c.superficie) {
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).navigationBarsPadding().padding(bottom = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            TituloSeccion(if (generar) "¿Generar las notas de pedido?" else "Repartir entre fábricas")
            Text(
                if (generar) "Se genera una nota de pedido por fábrica, cada una con sus ítems a precio de fábrica. Cada fábrica asigna su siguiente N° de nota (no se reutiliza)."
                else "Elige qué fábrica hace cada ítem. Puedes cambiarlo hasta generar las notas de pedido.",
                style = MaterialTheme.typography.bodyMedium,
                color = c.tintaSuave,
            )
            // Sin repartir el ancho: en un teléfono de 360 dp cada botón toma su fila y el nombre se lee entero.
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                FABRICAS.forEach { f -> BotonSecundario("Todo a ${nombreFabrica[f]}", { elegidas = elegidas.mapValues { f }; error = null }) }
            }
            lineas.forEach { l ->
                val i = l.indice!!
                Column(Modifier.fillMaxWidth().clip(Radios.lg).background(c.panel).padding(12.dp)) {
                    Text("${l.cantidad} × ${nombreProducto(descripcionLinea(l))}", style = MaterialTheme.typography.titleSmall, color = c.tinta)
                    Text(l.producto.codigo, style = MaterialTheme.typography.bodySmall, color = c.apagado)
                    Spacer(Modifier.height(6.dp))
                    // Lo que hace cada fábrica, bajo su opción (en la web es la ayuda al pasar el puntero).
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        FABRICAS.forEach { f ->
                            Column(Modifier.weight(1f)) {
                                ChipFiltro(nombreFabrica.getValue(f), elegidas[i] == f, { elegidas = elegidas + (i to f); error = null })
                                Text(productosFabrica.getValue(f), style = MaterialTheme.typography.labelSmall, color = c.apagado, modifier = Modifier.padding(top = 4.dp, start = 4.dp))
                            }
                        }
                    }
                }
            }
            Text(resumenReparto(lineas.map { elegidas[it.indice!!] }, generar), style = MaterialTheme.typography.bodyMedium, color = c.tinta)
            error?.let { Aviso(it, tono = TonoAviso.PELIGRO) }
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                BotonPrincipal(if (!generar) "Guardar reparto" else if (varias) "Generar notas de pedido" else "Generar nota de pedido", {
                    val sin = lineas.filter { elegidas[it.indice!!] == null }
                    if (generar && sin.isNotEmpty()) {
                        error = "Elige la fábrica de ${if (sin.size == 1) "un ítem" else "${sin.size} ítems"}: ${sin.joinToString(", ") { "${it.cantidad} × ${nombreProducto(descripcionLinea(it))}" }}."
                        return@BotonPrincipal
                    }
                    val cambios = lineas.filter { elegidas[it.indice!!] != q.solicitudes[it.indice!!].fabrica }.associate { it.indice!! to elegidas[it.indice!!] }
                    // La nota de Panguipulli no se genera sin quien recibe: se guarda el reparto (así Despacho pide esos
                    // datos y no hay que volver a elegirlo) y se avisa dónde completarlos.
                    if (generar && elegidas.values.any { exigeReceptor(it) } && !receptorCompleto(q.despacho)) {
                        val aviso = "Para generar la nota de pedido de Panguipulli completa en Despacho los datos de quien recibe."
                        if (cambios.isEmpty()) error = aviso
                        else { alCerrar(); vm.flujo({ Acciones.asignarFabricas(it.id, it.actualizada, cambios) }, aviso) }
                        return@BotonPrincipal
                    }
                    alCerrar()
                    if (generar) vm.flujo({ Acciones.generarNota(it.id, it.actualizada, cambios.ifEmpty { null }) })
                    else if (cambios.isNotEmpty()) vm.flujo({ Acciones.asignarFabricas(it.id, it.actualizada, cambios) }, "Fábricas asignadas.")
                }, Modifier.fillMaxWidth(), habilitado = !ocupado)
                BotonSecundario("Cancelar", alCerrar, Modifier.fillMaxWidth())
            }
        }
    }
}
