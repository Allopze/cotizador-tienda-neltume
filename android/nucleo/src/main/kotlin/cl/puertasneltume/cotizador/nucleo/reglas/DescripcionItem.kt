package cl.puertasneltume.cotizador.nucleo.reglas

import cl.puertasneltume.cotizador.nucleo.modelo.Cotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.Linea

// Descripción de un ítem de la cotización (src/negocio/descripcion-item.ts): la que se muestra, la que arma el
// sistema y la que se guarda cuando la persona la escribe a mano. Los vectores de paridad las mantienen iguales.

/** Línea valorizada que corresponde al ítem i (los incompletos no tienen línea). */
fun lineaDe(q: Cotizacion, i: Int): Linea? {
    if (q.incompletos.any { it.indice == i }) return null
    q.montos.lineas.firstOrNull { it.indice == i }?.let { return it }
    val index = i - q.incompletos.count { it.indice < i }
    return q.montos.lineas.getOrNull(index)
}

/** Nombre del ítem tal como se ve en la cotización. */
fun descripcionItem(q: Cotizacion, i: Int): String {
    val s = q.solicitudes.getOrNull(i)
    val texto = lineaDe(q, i)?.let { descripcionLinea(it) }?.takeIf { it.isNotEmpty() }
        ?: s?.descripcion?.takeIf { it.isNotEmpty() }
        ?: s?.modelo?.takeIf { it.isNotEmpty() }
        ?: "Producto por definir"
    return nombreProducto(texto)
}

/**
 * Descripción que arma el sistema para el ítem, sin la escrita a mano. Un ítem pendiente se muestra con su modelo;
 * null si aún no tiene modelo.
 */
fun descripcionGenerada(q: Cotizacion, i: Int): String? {
    val s = q.solicitudes.getOrNull(i)
    val linea = lineaDe(q, i) ?: return s?.modelo?.takeIf { it.isNotEmpty() }
    // Un personalizado se describe con su nombre y madera (servicio.ts, `recalcular`).
    return if (esPersonalizado(s)) linea.producto.descripcion else descripcionLinea(linea.copy(descripcionDocumento = null))
}

/**
 * Descripción para el documento que se guarda: vacía o igual a la generada queda en null, así el documento
 * sigue al ítem si después cambian el modelo, la madera o las medidas.
 */
fun descripcionAGuardar(q: Cotizacion, i: Int, texto: String): String? {
    val v = texto.trim()
    val generada = descripcionGenerada(q, i)
    return if (v.isEmpty() || (generada != null && (v == generada || v == nombreProducto(generada)))) null else v
}

/**
 * Texto con que abre el campo «Descripción para el documento»: el que se ve, para retocarlo, también en un ítem
 * pendiente (su modelo); sin modelo aún no hay descripción y abre vacío.
 */
fun descripcionEditable(q: Cotizacion, i: Int): String {
    val s = q.solicitudes.getOrNull(i)
    s?.descripcion?.takeIf { it.isNotEmpty() }?.let { return it }
    return if (lineaDe(q, i) != null || !s?.modelo.isNullOrEmpty()) descripcionItem(q, i) else ""
}
