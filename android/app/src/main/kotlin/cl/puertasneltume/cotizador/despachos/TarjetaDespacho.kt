package cl.puertasneltume.cotizador.despachos

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.diseno.Pildora
import cl.puertasneltume.cotizador.diseno.Rotulo
import cl.puertasneltume.cotizador.diseno.Tarjeta
import cl.puertasneltume.cotizador.nucleo.modelo.FilaDespacho
import cl.puertasneltume.cotizador.nucleo.modelo.IndicadorDespacho
import cl.puertasneltume.cotizador.nucleo.reglas.SIN_CLIENTE
import cl.puertasneltume.cotizador.nucleo.reglas.lugarReceptorFila
import cl.puertasneltume.cotizador.nucleo.reglas.textoBajoDespacho
import cl.puertasneltume.cotizador.nucleo.reglas.textoFacturacionFila
import cl.puertasneltume.cotizador.nucleo.reglas.textoFacturada
import cl.puertasneltume.cotizador.nucleo.reglas.textoNotaFila
import cl.puertasneltume.cotizador.nucleo.reglas.textoSalida

/** Chip de un indicador: ámbar los que piden atención, pizarra los informativos. */
@Composable
fun ChipIndicador(i: IndicadorDespacho, modifier: Modifier = Modifier) {
    val c = Neltume.colores
    when (i) {
        IndicadorDespacho.ATRASADO -> Pildora(i.etiqueta, c.peligroVelo, c.peligro, modifier)
        IndicadorDespacho.SIN_GUIA, IndicadorDespacho.SIN_DATOS_FACTURACION -> Pildora(i.etiqueta, c.ambarFondo, c.ambarTexto, modifier)
        IndicadorDespacho.POR_FACTURAR -> Pildora(i.etiqueta, c.pizarraVelo, c.pizarra, modifier)
    }
}

/**
 * Un dato de la tarjeta: rótulo a la izquierda (ancho fijo) y el valor con sus chips; en un teléfono de 320 dp el
 * valor salta de línea en vez de desbordar.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Linea(rotulo: String, valor: String?, chips: List<IndicadorDespacho> = emptyList(), detalles: List<String> = emptyList()) {
    val c = Neltume.colores
    Row(verticalAlignment = Alignment.Top) {
        Rotulo(rotulo, Modifier.width(84.dp).padding(top = 2.dp))
        Column(Modifier.weight(1f)) {
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
                itemVerticalAlignment = Alignment.CenterVertically,
            ) {
                if (valor != null) Text(valor, style = MaterialTheme.typography.bodyMedium, color = c.tinta)
                chips.forEach { ChipIndicador(it) }
            }
            detalles.filter { it.isNotEmpty() }.forEach { Text(it, style = MaterialTheme.typography.bodySmall, color = c.apagado) }
        }
    }
}

/**
 * Un pedido en el listado de Despachos: N° (monoespaciado) y cliente, las notas, la etapa con sus cinco puntos y lo
 * que falta, y los datos de despacho, facturación, transporte, guía y salida con sus indicadores al lado.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun TarjetaDespacho(f: FilaDespacho, alAbrir: () -> Unit, modifier: Modifier = Modifier) {
    val c = Neltume.colores
    val d = f.despacho
    val ind = f.etapa.indicadores
    Tarjeta(alAbrir, modifier) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                "N° ${f.numero ?: "—"}",
                style = MaterialTheme.typography.titleMedium.copy(fontFamily = FontFamily.Monospace),
                color = c.tinta,
            )
            Spacer(Modifier.width(10.dp))
            Text(
                f.cliente.nombre?.takeIf { it.isNotBlank() } ?: SIN_CLIENTE,
                Modifier.weight(1f),
                style = MaterialTheme.typography.titleSmall,
                color = c.tinta,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        if (f.notas.isNotEmpty()) Text(
            f.notas.joinToString(" · ") { textoNotaFila(it) },
            style = MaterialTheme.typography.bodySmall,
            color = c.apagado,
        )
        Spacer(Modifier.height(10.dp))
        EtapaTarjeta(f.etapa)
        Spacer(Modifier.height(10.dp))
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Linea("Despacho a", textoDireccion(d), detalles = listOf(textoBajoDespacho(d)))
            // Como la web: el documento pedido, la dirección del receptor de la factura y, ya facturada, «Facturada N° …».
            Linea(
                "Facturación",
                textoFacturacionFila(f.facturacion),
                ind.filter { it == IndicadorDespacho.POR_FACTURAR || it == IndicadorDespacho.SIN_DATOS_FACTURACION },
                listOfNotNull(lugarReceptorFila(f.facturacion), textoFacturada(f.facturacion)),
            )
            Linea("Transporte", textoTransporte(d), detalles = listOfNotNull(d.seguimiento?.takeIf { it.isNotBlank() }?.let { "N° de seguimiento $it" }))
            val sinGuia = d.guia.isNullOrBlank()
            Linea(
                "Guía",
                d.guia?.takeIf { it.isNotBlank() } ?: if (IndicadorDespacho.SIN_GUIA in ind) null else "—",
                if (sinGuia) ind.filter { it == IndicadorDespacho.SIN_GUIA } else emptyList(),
            )
            Linea("Salida", textoSalida(d), ind.filter { it == IndicadorDespacho.ATRASADO })
        }
    }
}
