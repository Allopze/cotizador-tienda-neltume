package cl.puertasneltume.cotizador.cotizar.panel

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import cl.puertasneltume.cotizador.cotizar.CotizadorViewModel
import cl.puertasneltume.cotizador.diseno.Aviso
import cl.puertasneltume.cotizador.diseno.BotonIcono
import cl.puertasneltume.cotizador.diseno.BotonPrincipal
import cl.puertasneltume.cotizador.diseno.BotonTexto
import cl.puertasneltume.cotizador.diseno.Campo
import cl.puertasneltume.cotizador.diseno.CampoPesos
import cl.puertasneltume.cotizador.diseno.Hoja
import cl.puertasneltume.cotizador.diseno.Iconos
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.diseno.TonoAviso
import cl.puertasneltume.cotizador.nucleo.modelo.Cotizacion
import cl.puertasneltume.cotizador.nucleo.reglas.CODIGO_FLETE
import cl.puertasneltume.cotizador.nucleo.reglas.aPesos
import cl.puertasneltume.cotizador.nucleo.reglas.cantidadFlete
import cl.puertasneltume.cotizador.nucleo.reglas.descripcionFlete
import cl.puertasneltume.cotizador.nucleo.reglas.leerPesos
import cl.puertasneltume.cotizador.nucleo.reglas.pesos
import cl.puertasneltume.cotizador.nucleo.reglas.unitarioFlete

/** Mensajes de la línea de flete, los de `FilaFlete` en src/app/cotizacion-panel.tsx. */
const val ERROR_CANTIDAD_FLETE = "La cantidad debe ser un número entero entre 1 y 10.000."
const val ERROR_UNITARIO_FLETE = "El flete debe ser un monto entero en pesos, entre \$0 y \$100.000.000."

/** Cantidad del flete: entero entre 1 y 10.000 (`fleteLinea.cantidad` del esquema). Null si sirve. */
fun errorCantidadFlete(texto: String): String? =
    if (texto.trim().toIntOrNull()?.let { it in 1..10_000 } == true) null else ERROR_CANTIDAD_FLETE

/** Unitario del flete: vacío es $0; entero entre $0 y $100.000.000 (`fleteLinea.unitario`). Null si sirve. */
fun errorUnitarioFlete(texto: String): String? = if (unitarioEscrito(texto) != null) null else ERROR_UNITARIO_FLETE

private fun unitarioEscrito(texto: String): Long? =
    (if (texto.isBlank()) 0L else leerPesos(texto).aPesos())?.takeIf { it in 0..100_000_000 }

/**
 * El flete como una línea más del detalle: descripción, cantidad y unitario sin IVA (cantidad × unitario), sin
 * descuento y fuera de la nota de pedido. Con `editable` se cambian sus tres campos y se quita con «Quitar flete»
 * (también si solo tiene descripción). Recién pedida con «Agregar flete», el foco va al unitario.
 */
@Composable
fun LineaFlete(q: Cotizacion, editable: Boolean, ocupado: Boolean, vm: CotizadorViewModel, panel: EstadoPanel) {
    val c = Neltume.colores
    var descripcion by remember(q.id, q.actualizada) { mutableStateOf(q.fleteDescripcion ?: "") }
    var cantidad by remember(q.id, q.actualizada) { mutableStateOf(cantidadFlete(q).toString()) }
    var unitario by remember(q.id, q.actualizada) { mutableStateOf(if (q.flete > 0) unitarioFlete(q).toString() else "") }
    var errorCantidad by remember(q.id, q.actualizada) { mutableStateOf<String?>(null) }
    var errorUnitario by remember(q.id, q.actualizada) { mutableStateOf<String?>(null) }
    val foco = remember { FocusRequester() }
    val recienAgregada = panel.agregandoFlete == q.id && q.flete <= 0 && q.fleteDescripcion.isNullOrEmpty()
    LaunchedEffect(recienAgregada, editable) { if (recienAgregada && editable) runCatching { foco.requestFocus() } }
    val conDatos = q.flete > 0 || !q.fleteDescripcion.isNullOrEmpty()
    Hoja(relleno = PaddingValues(16.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(descripcionFlete(q), style = MaterialTheme.typography.titleSmall, color = c.tinta)
                Text("$CODIGO_FLETE · ${cantidadFlete(q)} × ${pesos(unitarioFlete(q))}", style = MaterialTheme.typography.bodySmall, color = c.apagado)
                Text("Sin IVA · no lleva descuento", style = MaterialTheme.typography.bodySmall, color = c.apagado)
            }
            Text(pesos(q.flete), style = MaterialTheme.typography.titleMedium, color = c.tinta)
            if (editable) BotonIcono(Iconos.Cerrar, "Quitar flete", {
                panel.agregandoFlete = null
                if (conDatos) vm.editar("flete", { quitarFlete() })
            }, habilitado = !ocupado)
        }
        if (editable) {
            Spacer(Modifier.height(10.dp))
            Campo(descripcion, { descripcion = it }, "Descripción", ayuda = "Vacía: «${descripcionFlete(q.copy(fleteDescripcion = null))}»", largoMaximo = 300)
            Spacer(Modifier.height(8.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Campo(
                    cantidad, { cantidad = it.filter(Char::isDigit); errorCantidad = null }, "Cantidad", Modifier.weight(1f),
                    error = errorCantidad, teclado = KeyboardType.Number, largoMaximo = 6,
                )
                CampoPesos(unitario, { unitario = it; errorUnitario = null }, "Unitario sin IVA", Modifier.weight(1.4f), error = errorUnitario, foco = foco)
            }
            Spacer(Modifier.height(8.dp))
            BotonPrincipal("Guardar flete", {
                errorCantidad = errorCantidadFlete(cantidad)
                errorUnitario = errorUnitarioFlete(unitario)
                val n = cantidad.trim().toIntOrNull()
                val u = unitarioEscrito(unitario)
                if (errorCantidad == null && errorUnitario == null && n != null && u != null)
                    vm.editar("flete", { fleteLinea(descripcion, n, u) })
            }, Modifier.fillMaxWidth(), habilitado = !ocupado)
        }
    }
}

/** Distingue el «Modificar» de la indicación del flete del de la barra y del aviso (pruebas). */
const val ETIQUETA_MODIFICAR_FLETE = "modificar-flete"

/**
 * En una emitida sin modificar no hay controles de edición: en el lugar del flete se indica cómo agregarlo, con
 * «Modificar» a un toque (entra en modo edición y abre la línea de flete).
 */
@Composable
fun IndicacionFlete(ocupado: Boolean, modificar: () -> Unit) {
    Aviso("Para agregar flete, toca Modificar", tono = TonoAviso.INFO) {
        BotonTexto("Modificar", modificar, Modifier.testTag(ETIQUETA_MODIFICAR_FLETE), icono = Iconos.Lapiz, habilitado = !ocupado)
    }
}
