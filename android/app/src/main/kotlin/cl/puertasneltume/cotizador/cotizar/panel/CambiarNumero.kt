package cl.puertasneltume.cotizador.cotizar.panel

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import cl.puertasneltume.cotizador.comun.LocalContenedor
import cl.puertasneltume.cotizador.diseno.BotonPrincipal
import cl.puertasneltume.cotizador.diseno.BotonSecundario
import cl.puertasneltume.cotizador.diseno.Campo
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.diseno.Radios
import cl.puertasneltume.cotizador.nucleo.modelo.Numeracion
import cl.puertasneltume.cotizador.nucleo.reglas.NumerosCL
import cl.puertasneltume.cotizador.nucleo.reglas.errorNumeroNuevo
import cl.puertasneltume.cotizador.nucleo.reglas.numeroEscrito
import cl.puertasneltume.cotizador.nucleo.reglas.serieDe
import cl.puertasneltume.cotizador.nucleo.reglas.nombreFabrica

private fun miles(n: Long) = NumerosCL.agruparMiles(n.toString())

/** Cambiar el número de la cotización o de una nota (administración): debe estar libre en su serie. */
@Composable
fun DialogoCambiarNumero(d: CambioNumero, alCerrar: () -> Unit, aplicar: (Int) -> Unit) {
    val c = Neltume.colores
    val api = LocalContenedor.current.api
    var numero by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    var numeracion by remember { mutableStateOf<Numeracion?>(null) }
    LaunchedEffect(Unit) { numeracion = runCatching { api.numeracion() }.getOrNull() }
    val serie = serieDe(numeracion, d.documento, d.fabrica)
    val nota = d.documento == "nota"
    val nombre = if (nota) "la nota de pedido N° ${d.actual}${d.fabrica?.let { " de ${nombreFabrica[it]}" } ?: ""}" else "la cotización N° ${d.actual}"
    val valido = errorNumeroNuevo(numero, d.actual, serie) == null
    val n = numeroEscrito(numero).toLongOrNull()
    AlertDialog(
        onDismissRequest = alCerrar,
        shape = Radios.hoja,
        containerColor = c.superficie,
        title = { Text("Cambiar el número de $nombre", style = MaterialTheme.typography.headlineSmall, color = c.tinta) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    "Se vuelve a generar ${if (d.conNotas) "su PDF y los de sus notas de pedido, que la nombran," else "su PDF"} con el número nuevo, y el cambio queda en la actividad. El PDF con el número anterior se reemplaza.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = c.tintaSuave,
                )
                Text(
                    if (serie == null) buildAnnotatedString { append("El número debe estar libre: uno que ya usa otro documento no se acepta.") }
                    else buildAnnotatedString {
                        append(if (nota && d.fabrica != null) "Notas de ${nombreFabrica[d.fabrica]}: " else "Cotizaciones: ")
                        append("el último número usado o reservado es el ")
                        withStyle(SpanStyle(fontWeight = FontWeight.SemiBold)) { append("N° ${miles(serie.ultimo.toLong())}") }
                        append(". Uno menor solo sirve si nunca se usó.")
                    },
                    style = MaterialTheme.typography.bodyMedium,
                    color = c.tintaSuave,
                )
                if (valido && serie != null && n != null && n > serie.ultimo) Text(
                    "La serie seguirá desde el N° ${miles(n + 1)}: los números que se salten no se usarán después.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = c.ambarTexto,
                )
                Campo(
                    numero, { numero = it; error = null }, "Número nuevo",
                    error = error, ayuda = "Hoy: ${miles(d.actual.toLong())}", teclado = KeyboardType.Number, largoMaximo = 13,
                )
            }
        },
        confirmButton = {
            BotonPrincipal("Cambiar número", {
                error = errorNumeroNuevo(numero, d.actual, serie)
                // El servidor guarda números de 32 bits: uno más largo no se envía (la web lo rechazaría en el servidor).
                if (error == null) n?.takeIf { it <= Int.MAX_VALUE }?.toInt()?.let(aplicar) ?: run { if (error == null) error = "El número debe ser un entero positivo." }
            })
        },
        dismissButton = { BotonSecundario("Cancelar", alCerrar) },
    )
}
