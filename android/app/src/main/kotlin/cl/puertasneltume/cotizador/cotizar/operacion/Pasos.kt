package cl.puertasneltume.cotizador.cotizar.operacion

import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.dp
import cl.puertasneltume.cotizador.diseno.LineaPasos
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.nucleo.modelo.Cotizacion
import cl.puertasneltume.cotizador.nucleo.reglas.EtapaProduccion
import cl.puertasneltume.cotizador.nucleo.reglas.Fechas
import cl.puertasneltume.cotizador.nucleo.reglas.PASOS
import cl.puertasneltume.cotizador.nucleo.reglas.avancePedido
import cl.puertasneltume.cotizador.nucleo.reglas.etapaProduccion
import cl.puertasneltume.cotizador.nucleo.reglas.porcentaje
import cl.puertasneltume.cotizador.nucleo.reglas.sinTransportista
import cl.puertasneltume.cotizador.nucleo.reglas.totalPagado

/**
 * La línea corta bajo cada paso (`detallesPasos` de seguimiento-operacion.tsx): la fecha de emisión y de aprobación,
 * el porcentaje pagado, los N° de las notas, el avance de la producción, el transportista y si está facturada.
 */
internal fun detallesPasos(q: Cotizacion): Map<String, String?> {
    val vigentes = q.notas.filter { !it.anulada }
    val pagado = totalPagado(q)
    val total = q.montos.total
    val porcentajePagado = if (total > 0) minOf(100.0, pagado * 100.0 / total) else 0.0
    val transporte = q.despacho?.transporte
    return mapOf(
        "Emitida" to q.fechaEmision?.let { Fechas.corta(it) },
        "Aprobada" to q.fechaAprobacion?.let { Fechas.corta(it) },
        "Anticipo" to if (pagado > 0) porcentaje(porcentajePagado) else null,
        "Notas" to vigentes.takeIf { it.isNotEmpty() }?.joinToString(" y ") { "N° ${it.numero}" },
        "Producción" to when {
            vigentes.isEmpty() -> null
            vigentes.size > 1 -> "${vigentes.count { etapaProduccion(it) == EtapaProduccion.TERMINADA }} de ${vigentes.size} fábricas"
            else -> etapaProduccion(vigentes[0]).etiqueta
        },
        "Despacho" to transporte?.takeIf { it.isNotEmpty() && !sinTransportista(it) },
        "Facturada" to if (q.facturacion?.facturada == true) "Registrada" else null,
    )
}

/** «Paso 4 de 8: Anticipo, 50 %» o «Pedido completo» (`pasos-resumen` de linea-pasos.tsx). */
internal fun resumenPasos(actual: Int, detalles: Map<String, String?>): String =
    if (actual >= PASOS.size) "Pedido completo"
    else "Paso ${actual + 1} de ${PASOS.size}: ${PASOS[actual]}${detalles[PASOS[actual]]?.let { ", $it" } ?: ""}"

/**
 * Los ocho pasos del pedido con su detalle. Como en la web, en un teléfono la línea va sin textos y el resumen dice
 * en qué paso va; con espacio (tablet), cada paso lleva su nombre y su detalle debajo.
 */
@Composable
internal fun PasosPedido(q: Cotizacion) {
    val c = Neltume.colores
    val avance = avancePedido(q)
    val detalles = detallesPasos(q)
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        val ancha = maxWidth >= 600.dp
        Column {
            LineaPasos(avance.hechos, avance.actual)
            if (ancha) RotulosPasos(avance.hechos, avance.actual, detalles)
            else {
                Spacer(Modifier.height(6.dp))
                Text(resumenPasos(avance.actual, detalles), style = MaterialTheme.typography.bodyMedium, color = c.tinta)
            }
        }
    }
}

/** Nombre y detalle de cada paso, centrados bajo su punto de la línea (mismo radio que `LineaPasos`). */
@Composable
private fun RotulosPasos(hechos: List<Boolean>, actual: Int, detalles: Map<String, String?>) {
    val c = Neltume.colores
    Layout(
        content = {
            PASOS.forEachIndexed { i, paso ->
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(
                        paso,
                        style = MaterialTheme.typography.labelMedium,
                        color = if (hechos.getOrElse(i) { false } || i == actual) c.tinta else c.apagado,
                        textAlign = TextAlign.Center,
                    )
                    detalles[paso]?.let { Text(it, style = MaterialTheme.typography.labelSmall, color = c.apagado, textAlign = TextAlign.Center) }
                }
            }
        },
        modifier = Modifier.fillMaxWidth().padding(top = 6.dp),
    ) { medibles, restricciones ->
        val ancho = restricciones.maxWidth
        val radio = 11.dp.roundToPx()
        val tramo = (ancho - radio * 2) / (PASOS.size - 1)
        val colocables = medibles.map { it.measure(Constraints(maxWidth = tramo.coerceAtLeast(0))) }
        layout(ancho, colocables.maxOfOrNull { it.height } ?: 0) {
            colocables.forEachIndexed { i, p ->
                val x = (radio + i * tramo - p.width / 2).coerceIn(0, (ancho - p.width).coerceAtLeast(0))
                p.placeRelative(x, 0)
            }
        }
    }
}
