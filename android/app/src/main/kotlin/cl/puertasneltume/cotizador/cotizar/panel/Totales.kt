package cl.puertasneltume.cotizador.cotizar.panel

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import cl.puertasneltume.cotizador.cotizar.CotizadorViewModel
import cl.puertasneltume.cotizador.cotizar.EstadoCotizador
import cl.puertasneltume.cotizador.diseno.BotonSecundario
import cl.puertasneltume.cotizador.diseno.BotonTexto
import cl.puertasneltume.cotizador.diseno.Campo
import cl.puertasneltume.cotizador.diseno.Divisor
import cl.puertasneltume.cotizador.diseno.Hoja
import cl.puertasneltume.cotizador.diseno.Iconos
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.nucleo.modelo.Cotizacion
import cl.puertasneltume.cotizador.nucleo.reglas.Limites
import cl.puertasneltume.cotizador.nucleo.reglas.aCentesimas
import cl.puertasneltume.cotizador.nucleo.reglas.conDosDecimales
import cl.puertasneltume.cotizador.nucleo.reglas.contarPuertas
import cl.puertasneltume.cotizador.nucleo.reglas.descuentoEsManual
import cl.puertasneltume.cotizador.nucleo.reglas.ivaTexto
import cl.puertasneltume.cotizador.nucleo.reglas.jsTexto
import cl.puertasneltume.cotizador.nucleo.reglas.leerPorcentaje
import cl.puertasneltume.cotizador.nucleo.reglas.pct
import cl.puertasneltume.cotizador.nucleo.reglas.pesos
import cl.puertasneltume.cotizador.nucleo.reglas.porcentaje
import cl.puertasneltume.cotizador.nucleo.reglas.resumenDescuentosItems
import cl.puertasneltume.cotizador.nucleo.reglas.siguienteTramo
import cl.puertasneltume.cotizador.nucleo.reglas.textoPuertas
import cl.puertasneltume.cotizador.nucleo.reglas.textoTramo
import cl.puertasneltume.cotizador.nucleo.reglas.tramoAplicable

/** Error del descuento escrito, el de `Totales` en src/app/panel-totales.tsx. Null si sirve. */
fun errorDescuento(texto: String, maximo: Double): String? {
    val n = leerPorcentaje(texto)
    if (!n.isFinite() || n < 0 || n > maximo) return "El descuento debe estar entre 0 y ${jsTexto(maximo)}%."
    if (!conDosDecimales(n)) return "Usa como máximo dos decimales."
    return null
}

/**
 * Subtotal, descuento, total sin IVA, IVA y total, todos tal como los calcula el servidor (`q.montos`): la app solo
 * suma el flete al subtotal, igual que la web y el PDF. El descuento se edita aquí; su origen (tramo por cantidad o
 * manual) va debajo, como `OrigenDescuento` de la web.
 */
@Composable
fun Totales(q: Cotizacion, editable: Boolean, e: EstadoCotizador, vm: CotizadorViewModel) {
    val c = Neltume.colores
    val m = q.montos
    val reglas = q.reglas
    val editaDescuento = editable && m.lineas.isNotEmpty()
    var descuento by remember(q.id, q.actualizada) { mutableStateOf(if (q.descuento > 0) jsTexto(q.descuento).replace('.', ',') else "") }
    var error by remember { mutableStateOf<String?>(null) }
    val (ahorro, subtotalOriginal) = resumenDescuentosItems(m)
    val puertas = contarPuertas(m.lineas)
    val tramos = reglas?.descuentosPorCantidad.orEmpty()
    val maximo = reglas?.descuentoMaximo ?: Limites.DESCUENTO_MAXIMO
    Hoja {
        Text("Totales", style = MaterialTheme.typography.headlineSmall, color = c.tinta)
        Spacer(Modifier.height(10.dp))
        if (ahorro > 0) {
            FilaTotal("Subtotal original", pesos(subtotalOriginal + m.flete))
            FilaTotal("Descuentos especiales", "−${pesos(ahorro)}")
        }
        if (m.descuento > 0 || ahorro > 0 || editaDescuento) FilaTotal("Subtotal", pesos(m.subtotal + m.flete))
        if (m.descuento > 0 || editaDescuento) {
            FilaTotal(
                "Descuento",
                if (m.descuento > 0) "${pct(m.descuentoPorcentaje)}${if (m.flete > 0) " sobre productos" else ""} · −${pesos(m.descuento)}" else "Sin descuento",
            )
            if (tramos.isNotEmpty()) {
                val manual = descuentoEsManual(q)
                val tramo = tramoAplicable(tramos, puertas)
                val linea = if (manual) "Descuento manual: ${porcentaje(q.descuento)}"
                else "Descuento por cantidad: ${if (tramo != null) "${textoPuertas(puertas)} → ${porcentaje(q.descuento)}" else "aún no aplica (${textoPuertas(puertas)})"}"
                val detalle = if (manual) {
                    val automatico = tramo?.let { minOf(aCentesimas(it.porcentaje), maximo) } ?: 0.0
                    "Automático: ${if (automatico > 0) porcentaje(automatico) else "sin descuento"} con ${textoPuertas(puertas)}"
                } else siguienteTramo(tramos, puertas)?.let { "Siguiente tramo: ${textoTramo(it)}" }
                Text(linea, style = MaterialTheme.typography.bodySmall, color = c.verde)
                detalle?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = c.apagado) }
                if (manual && editaDescuento)
                    BotonTexto("Restaurar automático", { vm.editar("descuento", { descuentoAutomatico() }) }, icono = Iconos.Volver, habilitado = !e.ocupado)
            }
        }
        FilaTotal("Total sin IVA", pesos(m.neto))
        FilaTotal("IVA ${ivaTexto(reglas?.iva)}", pesos(m.iva))
        Divisor(Modifier.padding(vertical = 8.dp))
        FilaTotal(if (q.incompletos.isNotEmpty()) "Total parcial" else "Total", pesos(m.total), destacado = true)
        if (editaDescuento) {
            Spacer(Modifier.height(12.dp))
            Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Campo(
                    descuento,
                    { descuento = it; error = null },
                    "Descuento",
                    Modifier.weight(1f),
                    error = error,
                    teclado = KeyboardType.Decimal,
                    sufijo = "%",
                    ayuda = "Hasta ${pct(maximo)}",
                )
                BotonSecundario("Aplicar", {
                    error = errorDescuento(descuento, maximo)
                    if (error == null) vm.editar("descuento", { descuento(aCentesimas(leerPorcentaje(descuento))) })
                }, Modifier.padding(top = 6.dp), habilitado = !e.ocupado)
            }
        }
    }
}

@Composable
private fun FilaTotal(etiqueta: String, valor: String, destacado: Boolean = false) {
    val c = Neltume.colores
    Row(Modifier.fillMaxWidth().padding(vertical = 3.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(etiqueta, style = if (destacado) MaterialTheme.typography.titleMedium else MaterialTheme.typography.bodyMedium, color = if (destacado) c.tinta else c.tintaSuave, modifier = Modifier.weight(1f))
        Text(valor, style = if (destacado) MaterialTheme.typography.headlineSmall else MaterialTheme.typography.bodyMedium, color = c.tinta)
    }
}
