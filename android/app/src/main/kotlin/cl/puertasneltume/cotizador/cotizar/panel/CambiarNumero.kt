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
import cl.puertasneltume.cotizador.nucleo.modelo.Fabrica
import cl.puertasneltume.cotizador.nucleo.modelo.Numeracion
import cl.puertasneltume.cotizador.nucleo.reglas.NumerosCL
import cl.puertasneltume.cotizador.nucleo.reglas.nombreFabrica
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.intOrNull

/** Último número usado o reservado de una serie y hasta dónde puede saltar (`GET /api/accion?numeracion=1`). */
data class Serie(val ultimo: Int, val tope: Int)

/** La serie del documento: la de cotizaciones o la de notas de su fábrica. Null si no llegó. */
fun serieDe(n: Numeracion?, documento: String, fabrica: Fabrica?): Serie? {
    if (n == null) return null
    if (documento != "nota" || fabrica == null) return Serie(n.ultimo ?: (n.siguiente - 1), n.tope)
    val s = n.notas?.get(fabrica.clave) as? JsonObject ?: return null
    val siguiente = (s["siguiente"] as? JsonPrimitive)?.intOrNull
    val ultimo = (s["ultimo"] as? JsonPrimitive)?.intOrNull ?: siguiente?.minus(1) ?: return null
    val tope = (s["tope"] as? JsonPrimitive)?.intOrNull ?: return null
    return Serie(ultimo, tope)
}

private fun miles(n: Long) = NumerosCL.agruparMiles(n.toString())

/** «1.250» se lee como 1250: los puntos de miles no invalidan el número (como la web). */
fun numeroEscrito(texto: String) = texto.replace(Regex("""[.\s]"""), "")

/** Error del número nuevo, los mensajes de `FormCambioNumero` (src/app/dialogos-cotizacion.tsx). Null si sirve. */
fun errorNumeroNuevo(texto: String, actual: Int, serie: Serie?): String? {
    val escrito = numeroEscrito(texto)
    if (escrito.isEmpty()) return "Escribe el número nuevo."
    val n = escrito.takeIf { e -> e.all { it.isDigit() } }?.toLongOrNull()
    if (n == null || n <= 0 || n > Int.MAX_VALUE) return "El número debe ser un entero positivo."
    if (n == actual.toLong()) return "El documento ya tiene el N° ${miles(actual.toLong())}."
    if (serie != null && n > serie.tope) return "El número puede saltar hasta 1.000 sobre el último: elige uno hasta el ${miles(serie.tope.toLong())}."
    return null
}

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
                if (error == null) n?.toInt()?.let(aplicar)
            })
        },
        dismissButton = { BotonSecundario("Cancelar", alCerrar) },
    )
}

/**
 * Error del número a mano al emitir, `errorNumeroManual` de src/app/dialogos-cotizacion.tsx. Vacío sirve (se asigna
 * el siguiente); sin la numeración solo se revisa que sea un entero positivo y el servidor valida el rango.
 */
fun errorNumeroManual(escrito: String, n: Numeracion?): String? {
    if (escrito.isEmpty()) return null
    val v = escrito.takeIf { e -> e.all { it.isDigit() } }?.toLongOrNull()
    if (v == null || v <= 0 || v > Int.MAX_VALUE) return "El número debe ser un entero positivo."
    if (n == null) return null
    if (v <= (n.ultimo ?: (n.siguiente - 1))) return "El N° ${miles(v)} ya se usó o quedó reservado: elige uno desde el ${miles(n.siguiente.toLong())}."
    if (v > n.tope) return "El número puede saltar hasta 1.000 sobre el último: elige uno entre el ${miles(n.siguiente.toLong())} y el ${miles(n.tope.toLong())}."
    return null
}
