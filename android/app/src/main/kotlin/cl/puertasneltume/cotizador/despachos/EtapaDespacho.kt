package cl.puertasneltume.cotizador.despachos

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import cl.puertasneltume.cotizador.diseno.ColoresNeltume
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.nucleo.modelo.EstadoPasoDespacho
import cl.puertasneltume.cotizador.nucleo.modelo.EtapaDespacho

// La etapa de un pedido como la dibuja la web (etapa-despacho.tsx): cinco puntos unidos por un trazo —hecho: ✓ sobre
// círculo lleno; actual: anillo de color; pendiente: círculo vacío gris— y la línea «{etiqueta} · {falta}».

/** Un punto de la etapa, centrado en `centro`. */
private fun DrawScope.punto(estado: EstadoPasoDespacho, centro: Offset, radio: Float, c: ColoresNeltume) {
    val trazo = 1.5.dp.toPx()
    when (estado) {
        EstadoPasoDespacho.HECHO -> {
            drawCircle(c.verde, radio, centro)
            val s = radio * 0.5f
            val visto = Stroke(1.6.dp.toPx(), cap = StrokeCap.Round)
            drawLine(c.sobreVerde, Offset(centro.x - s, centro.y), Offset(centro.x - s * 0.2f, centro.y + s * 0.75f), visto.width, StrokeCap.Round)
            drawLine(c.sobreVerde, Offset(centro.x - s * 0.2f, centro.y + s * 0.75f), Offset(centro.x + s, centro.y - s * 0.6f), visto.width, StrokeCap.Round)
        }
        EstadoPasoDespacho.ACTUAL -> {
            drawCircle(c.superficie, radio, centro)
            drawCircle(c.verde, radio - trazo / 2, centro, style = Stroke(trazo * 1.4f))
            drawCircle(c.verde, radio * 0.38f, centro)
        }
        EstadoPasoDespacho.PENDIENTE -> {
            drawCircle(c.superficie, radio, centro)
            drawCircle(c.lineaMedia, radio - trazo / 2, centro, style = Stroke(trazo))
        }
    }
}

/** Los cinco puntos unidos por un trazo: verde hasta el paso en curso, gris después. */
@Composable
fun PuntosEtapa(etapa: EtapaDespacho, modifier: Modifier = Modifier, tamano: Dp = 16.dp) {
    val c = Neltume.colores
    val descripcion = textoAccesibleEtapa(etapa)
    Canvas(modifier.fillMaxWidth().height(tamano).semantics { contentDescription = descripcion }) {
        val n = PASOS_DESPACHO.size
        val radio = size.height / 2
        val tramo = (size.width - radio * 2) / (n - 1)
        val y = size.height / 2
        val hasta = etapa.actual.coerceIn(0, n - 1)
        drawLine(c.lineaMedia, Offset(radio, y), Offset(size.width - radio, y), 1.5.dp.toPx())
        if (hasta > 0) drawLine(c.verde, Offset(radio, y), Offset(radio + hasta * tramo, y), 1.5.dp.toPx())
        for (i in 0 until n) punto(etapa.pasos.getOrElse(i) { EstadoPasoDespacho.PENDIENTE }, Offset(radio + i * tramo, y), radio, c)
    }
}

/** La línea «Producción · Falta que Santiago inicie la producción.»; en la tarjeta, recortada con elipsis. */
@Composable
fun LineaEtapa(etapa: EtapaDespacho, modifier: Modifier = Modifier, maxLineas: Int = 2) {
    val c = Neltume.colores
    Text(
        buildLinea(etapa, c.tinta),
        modifier,
        style = MaterialTheme.typography.bodyMedium,
        color = c.tintaSuave,
        maxLines = maxLineas,
        overflow = TextOverflow.Ellipsis,
    )
}

private fun buildLinea(etapa: EtapaDespacho, tinta: Color) = androidx.compose.ui.text.buildAnnotatedString {
    pushStyle(androidx.compose.ui.text.SpanStyle(color = tinta, fontWeight = FontWeight.W600))
    append(etapa.etiqueta)
    pop()
    append(" · ")
    append(etapa.falta)
}

/** La etapa en la tarjeta: los puntos y la línea debajo. */
@Composable
fun EtapaTarjeta(etapa: EtapaDespacho, modifier: Modifier = Modifier) {
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        PuntosEtapa(etapa)
        LineaEtapa(etapa)
    }
}

/** La etapa en la ficha: un paso por renglón con su nombre (en un teléfono angosto no caben cinco rótulos en fila). */
@Composable
fun PasosEtapa(etapa: EtapaDespacho, modifier: Modifier = Modifier) {
    val c = Neltume.colores
    Column(modifier.fillMaxWidth().semantics(mergeDescendants = true) {}, verticalArrangement = Arrangement.spacedBy(6.dp)) {
        PASOS_DESPACHO.forEachIndexed { i, paso ->
            val estado = etapa.pasos.getOrElse(i) { EstadoPasoDespacho.PENDIENTE }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(18.dp).clearAndSetSemantics {}) {
                    Canvas(Modifier.size(18.dp)) { punto(estado, center, size.minDimension / 2, c) }
                }
                Spacer(Modifier.width(10.dp))
                Text(
                    paso,
                    style = MaterialTheme.typography.bodyMedium.let { if (estado == EstadoPasoDespacho.ACTUAL) it.copy(fontWeight = FontWeight.W600) else it },
                    color = if (estado == EstadoPasoDespacho.PENDIENTE) c.apagado else c.tinta,
                )
            }
        }
        Spacer(Modifier.height(2.dp))
        LineaEtapa(etapa, maxLineas = Int.MAX_VALUE)
    }
}
