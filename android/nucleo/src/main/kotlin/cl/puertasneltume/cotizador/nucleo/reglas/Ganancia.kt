package cl.puertasneltume.cotizador.nucleo.reglas

import cl.puertasneltume.cotizador.nucleo.modelo.Producto
import java.text.Normalizer

// Ganancia (margen) de una línea: categoría del producto, margen estándar y el texto que lo explica
// (src/negocio/precios.ts `categoriaMargen`/`margenProducto`, src/negocio/ganancia.ts `textoMargen`). Vectores de paridad.

private fun textoNormalizado(s: String) =
    Normalizer.normalize(s, Normalizer.Form.NFD).replace(Regex("[\\u0300-\\u036f]"), "").uppercase()

/** Categoría de margen de un producto de catálogo. El orden importa: «MARA ENCHAPADA» es enchapada, jamás Mara sólida. */
fun categoriaMargen(p: Producto): String {
    val contexto = textoNormalizado("${p.modelo} ${p.tipo ?: ""} ${p.madera} ${p.descripcion}")
    val madera = textoNormalizado(p.madera).replace(Regex("\\s+"), " ").trim()
    fun hay(r: String) = Regex(r).containsMatchIn(contexto)
    if (p.familia == "PUERTA") return when {
        hay("PREPINTAD") -> "puertas_prepintadas"
        hay("ENCHAPAD") -> if ("MARA" in madera) "puertas_enchapadas_mara" else "otros"
        "OREGON" in madera -> "puertas_solidas_oregon"
        "MARA" in madera || "LENGA" in madera -> "puertas_solidas_mara_lenga"
        "RAULI" in madera -> "puertas_solidas_rauli"
        else -> "otros"
    }
    if (p.familia == "MARCO" && "FINGER" in madera)
        return if (hay("ENCHAP") && !hay("SIN\\s*ENCHAP|DESNUD")) "marcos_finger_enchapados" else "marcos_finger_sin_enchape"
    if (p.familia == "MARCO" && !hay("ENCHAP|PREPINT")) {
        if ("OREGON" in madera) return "marcos_solidos_oregon"
        if ("LENGA" in madera) return "marcos_solidos_lenga"
    }
    if (p.familia == "MARCO" || p.familia == "MOLDURA" || p.familia == "PIEZAS_T")
        return if (hay("ENCHAP|PREPINT|FINGER")) "otros" else "accesorios_madera_solida"
    return "otros"
}

/**
 * Margen estándar de la categoría según las reglas de la cotización: sin márgenes por categoría, su `ajuste`; una
 * categoría que esas reglas no traen usa su `otros` y, si tampoco, el `ajuste`.
 */
fun margenProducto(p: Producto, ajuste: Double, margenes: Map<String, Double>?): Double {
    if (margenes == null) return ajuste
    return margenes[categoriaMargen(p)] ?: margenes["otros"] ?: ajuste
}

/**
 * Margen estándar de un producto (src/negocio/precios.ts `margenEstandar`): el que deja su precio de venta fijo, si lo
 * tiene y está dentro del rango permitido sobre su costo; si no, el de su categoría.
 */
fun margenEstandar(p: Producto, ajuste: Double, margenes: Map<String, Double>?): Double {
    val fijo = p.precioVenta
    return if (fijo != null && fijo > 0 && Limites.precioEnRango(fijo.toDouble(), p.precioNeto)) fijo / p.precioNeto - 1
    else margenProducto(p, ajuste, margenes)
}

/** «Ganancia estándar: 55 % · Ganancia aplicada: 42 % · cambiada a mano en esta línea». Márgenes en fracción. */
fun textoMargen(estandar: Double, aplicado: Double, origen: OrigenMargen): String {
    val sufijo = when (origen) {
        OrigenMargen.LINEA -> " · cambiada a mano en esta línea"
        OrigenMargen.COTIZACION -> " · cambiada a mano para toda la cotización"
        OrigenMargen.PRECIO -> " · según el precio unitario fijado a mano"
        OrigenMargen.CATEGORIA -> ""
    }
    return "Ganancia estándar: ${porcentaje(margenAPorcentaje(estandar))} · Ganancia aplicada: ${porcentaje(margenAPorcentaje(aplicado))}$sufijo"
}
