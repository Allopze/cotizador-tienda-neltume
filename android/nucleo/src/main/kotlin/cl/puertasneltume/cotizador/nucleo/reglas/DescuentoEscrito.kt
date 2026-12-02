package cl.puertasneltume.cotizador.nucleo.reglas

import cl.puertasneltume.cotizador.nucleo.modelo.DescuentoItem

// Descuento especial de un ítem escrito a mano (src/negocio/descuento-item.ts) y los rechazos que se cotizan como
// especial (`SIN_CATALOGO`, src/negocio/personalizados.ts). Vectores de paridad.

/** Rechazos de algo que el catálogo no tiene: se cotizan como especial. */
val SIN_CATALOGO = setOf("modelo_desconocido", "madera_desconocida", "madera_no_disponible", "medida_no_disponible")

/** Lee el texto según el tipo: «15», «15,5 %» o «$5.000». Vacío es 0 (sin descuento). */
fun leerDescuento(tipo: String, texto: String) = if (tipo == "porcentaje") leerPorcentaje(texto) else leerPesos(texto)

/** Descuento que se guarda con lo escrito (ya validado): vacío o 0 lo quita; un porcentaje lleva dos decimales. */
fun descuentoEscrito(tipo: String, texto: String): DescuentoItem? {
    val valor = leerDescuento(tipo, texto)
    if (valor.isNaN() || valor == 0.0) return null
    return DescuentoItem(tipo, if (tipo == "porcentaje") Math.round(valor * 100) / 100.0 else valor)
}

/** Mensaje de error de un descuento escrito, o null si es válido. El monto nunca supera el precio unitario. */
fun errorDescuentoItem(tipo: String, texto: String, precioUnitario: Long): String? {
    val n = leerDescuento(tipo, texto)
    if (!n.isFinite() || n < 0) return "Escribe un número positivo."
    if (tipo == "porcentaje") {
        if (n > 100) return "El descuento no puede superar 100 %."
        if (!conDosDecimales(n)) return "Usa como máximo dos decimales."
        return null
    }
    if (n.aPesos() == null) return "Escribe un monto entero en pesos."
    if (n > precioUnitario) return "El descuento no puede superar el precio unitario (${pesos(precioUnitario)})."
    return null
}
