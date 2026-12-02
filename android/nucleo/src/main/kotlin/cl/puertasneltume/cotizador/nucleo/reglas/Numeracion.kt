package cl.puertasneltume.cotizador.nucleo.reglas

import cl.puertasneltume.cotizador.nucleo.modelo.Fabrica
import cl.puertasneltume.cotizador.nucleo.modelo.Numeracion
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.intOrNull

// Numeración elegida a mano: al emitir y al cambiar el número de un documento (src/negocio/numeracion.ts).

/** Una serie de números: último usado o reservado, siguiente y hasta dónde puede saltar (`Numeracion` de la web). */
@Serializable
data class Serie(val ultimo: Int, val siguiente: Int, val tope: Int)

private fun miles(n: Long) = NumerosCL.agruparMiles(n.toString())

/** «1.250» se lee como 1250: los puntos de miles y los espacios no invalidan el número. */
fun numeroEscrito(texto: String) = texto.replace(Regex("""[.\s]"""), "")

private fun entero(escrito: String): Long? =
    escrito.takeIf { e -> e.isNotEmpty() && e.all { it in '0'..'9' } }?.toLongOrNull()?.takeIf { it > 0 }

/**
 * Error del número escrito al emitir, o null si sirve. Sin la serie (no llegó), solo se revisa que sea un entero
 * positivo: el servidor vuelve a validar el rango.
 */
fun errorNumeroManual(escrito: String, serie: Serie?): String? {
    if (escrito.isEmpty()) return null
    val n = entero(escrito) ?: return "El número debe ser un entero positivo."
    if (serie == null) return null
    if (n <= serie.ultimo) return "El N° ${miles(n)} ya se usó o quedó reservado: elige uno desde el ${miles(serie.siguiente.toLong())}."
    if (n > serie.tope)
        return "El número puede saltar hasta 1.000 sobre el último: elige uno entre el ${miles(serie.siguiente.toLong())} y el ${miles(serie.tope.toLong())}."
    return null
}

/** La serie del documento: la de cotizaciones o, para una nota con fábrica, la de esa fábrica. Null si no llegó. */
fun serieDe(n: Numeracion?, documento: String, fabrica: Fabrica?): Serie? {
    if (n == null) return null
    if (documento == "nota" && fabrica != null) {
        val s = n.notas?.get(fabrica.clave) as? JsonObject ?: return null
        fun campo(nombre: String) = (s[nombre] as? JsonPrimitive)?.intOrNull
        return Serie(campo("ultimo") ?: return null, campo("siguiente") ?: return null, campo("tope") ?: return null)
    }
    return Serie(n.ultimo ?: (n.siguiente - 1), n.siguiente, n.tope)
}

/** Error del número nuevo de un documento ya emitido, o null si sirve (uno menor solo si nunca se usó: servidor). */
fun errorNumeroNuevo(numero: String, actual: Int, serie: Serie?): String? {
    val escrito = numeroEscrito(numero)
    if (escrito.isEmpty()) return "Escribe el número nuevo."
    val n = entero(escrito) ?: return "El número debe ser un entero positivo."
    if (n == actual.toLong()) return "El documento ya tiene el N° ${miles(actual.toLong())}."
    if (serie != null && n > serie.tope) return "El número puede saltar hasta 1.000 sobre el último: elige uno hasta el ${miles(serie.tope.toLong())}."
    return null
}
