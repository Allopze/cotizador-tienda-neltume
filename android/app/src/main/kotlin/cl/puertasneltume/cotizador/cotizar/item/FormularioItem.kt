package cl.puertasneltume.cotizador.cotizar.item

import cl.puertasneltume.cotizador.nucleo.reglas.errorDescuentoItem
import cl.puertasneltume.cotizador.nucleo.reglas.descuentoEscrito
import cl.puertasneltume.cotizador.nucleo.api.Cambios
import cl.puertasneltume.cotizador.nucleo.modelo.Cotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.Linea
import cl.puertasneltume.cotizador.nucleo.modelo.TipoMedida
import cl.puertasneltume.cotizador.nucleo.reglas.CampoMedida
import cl.puertasneltume.cotizador.nucleo.reglas.Limites
import cl.puertasneltume.cotizador.nucleo.reglas.aPesos
import cl.puertasneltume.cotizador.nucleo.reglas.decimalCampo
import cl.puertasneltume.cotizador.nucleo.reglas.descripcionAGuardar
import cl.puertasneltume.cotizador.nucleo.reglas.descripcionEditable
import cl.puertasneltume.cotizador.nucleo.reglas.errorMargenTexto
import cl.puertasneltume.cotizador.nucleo.reglas.esLibre
import cl.puertasneltume.cotizador.nucleo.reglas.esPersonalizado
import cl.puertasneltume.cotizador.nucleo.reglas.familiaItem
import cl.puertasneltume.cotizador.nucleo.reglas.jsTexto
import cl.puertasneltume.cotizador.nucleo.reglas.leerMedida
import cl.puertasneltume.cotizador.nucleo.reglas.leerPesos
import cl.puertasneltume.cotizador.nucleo.reglas.leerPorcentajeConSigno
import cl.puertasneltume.cotizador.nucleo.reglas.lineaDe
import cl.puertasneltume.cotizador.nucleo.reglas.margenAPorcentaje
import cl.puertasneltume.cotizador.nucleo.reglas.porcentajeAMargen
import kotlin.math.abs

// Detalle de un ítem (cotizacion-panel.tsx, «Editar detalles»): lo que se escribe, cómo se valida y qué se envía.
// La web guarda campo por campo; la app junta los campos cambiados y los guarda de una vez («Guardar cambios»).

const val ERROR_CANTIDAD = "La cantidad debe ser un número entero entre 1 y 10.000."
const val ERROR_PRECIO = "El precio debe ser un entero entre $1 y $100.000.000."
const val ERROR_PRECIO_PERSONALIZADO = "Un producto personalizado necesita su precio unitario."
const val ERROR_COSTO = "El costo de fábrica debe ser un monto entero en pesos, entre $1 y $100.000.000."
// Mensajes del servidor (edicion.ts) para un especial sin nombre o sin madera: la app los adelanta con el mismo texto.
const val ERROR_NOMBRE_ESPECIAL = "El producto personalizado necesita un nombre."
const val ERROR_MADERA_ESPECIAL = "Indica la madera del producto personalizado."

/** Lo que muestra cada campo del detalle, como texto. */
data class CamposItem(
    val cantidad: String = "",
    val modelo: String = "",
    val madera: String = "",
    val ancho: String = "",
    val alto: String = "",
    val medida: String = "",
    val tipo: TipoMedida? = null,
    val descripcion: String = "",
    val observaciones: String = "",
    val precio: String = "",
    val costo: String = "",
    val ganancia: String = "",
    val descTipo: String = "porcentaje",
    val descValor: String = "",
    val familiaEspecial: String = "PUERTA",
)

private fun textoGanancia(margen: Double?) = margen?.let { jsTexto(margenAPorcentaje(it)).replace('.', ',') } ?: ""

/**
 * Con qué abre el detalle. La descripción abre con el texto que se ve (`descripcionEditable`, regla común con la web)
 * y la ganancia con la aplicada a la línea, como el campo «Ganancia de la línea (%)» de la web.
 */
fun camposIniciales(q: Cotizacion, i: Int): CamposItem {
    val s = q.solicitudes[i]
    val l = lineaDe(q, i)
    val tipoDescuento = s.descuento?.tipo ?: "porcentaje"
    return CamposItem(
        cantidad = (l?.cantidad ?: s.cantidad)?.toString() ?: "",
        modelo = s.modelo ?: "",
        madera = s.madera ?: "",
        ancho = s.ancho?.let(::decimalCampo) ?: "",
        alto = s.alto?.let(::decimalCampo) ?: "",
        medida = s.medida ?: "",
        tipo = s.tipoMedida,
        descripcion = descripcionEditable(q, i),
        observaciones = s.observaciones ?: "",
        precio = s.precioUnitario?.toString() ?: "",
        costo = s.costoFabrica?.let { Math.round(it) }?.toString() ?: "",
        ganancia = textoGanancia(l?.margen ?: s.margen),
        descTipo = tipoDescuento,
        descValor = textoDescuentoGuardado(s.descuento, tipoDescuento),
        familiaEspecial = s.personalizado?.familia ?: familiaItem(s, l?.producto?.familia, rechazoDe(q, i)),
    )
}

/**
 * Cuántos campos del detalle difieren de lo guardado (`camposSueltos` de la web): el diálogo de emitir avisa que hay
 * datos escritos sin guardar.
 */
fun camposSinGuardar(base: CamposItem, f: CamposItem): Int = listOf(
    base.cantidad to f.cantidad, base.modelo to f.modelo, base.madera to f.madera, base.ancho to f.ancho,
    base.alto to f.alto, base.medida to f.medida, base.descripcion to f.descripcion, base.observaciones to f.observaciones,
    base.precio to f.precio, base.costo to f.costo, base.ganancia to f.ganancia, base.descValor to f.descValor,
).count { (a, b) -> a.trim() != b.trim() } +
    listOf(base.tipo != f.tipo, base.descTipo != f.descTipo, base.familiaEspecial != f.familiaEspecial).count { it }

/**
 * Lo que llega del servidor mientras el detalle está abierto (una conversión, «Agregar como observación», otra
 * vendedora): pasa a los campos que la persona no tocó; lo que escribió se conserva.
 */
fun rebasar(actual: CamposItem, base: CamposItem, nuevo: CamposItem): CamposItem {
    fun <T> r(a: T, b: T, n: T) = if (a == b) n else a
    return CamposItem(
        cantidad = r(actual.cantidad, base.cantidad, nuevo.cantidad),
        modelo = r(actual.modelo, base.modelo, nuevo.modelo),
        madera = r(actual.madera, base.madera, nuevo.madera),
        ancho = r(actual.ancho, base.ancho, nuevo.ancho),
        alto = r(actual.alto, base.alto, nuevo.alto),
        medida = r(actual.medida, base.medida, nuevo.medida),
        tipo = r(actual.tipo, base.tipo, nuevo.tipo),
        descripcion = r(actual.descripcion, base.descripcion, nuevo.descripcion),
        observaciones = r(actual.observaciones, base.observaciones, nuevo.observaciones),
        precio = r(actual.precio, base.precio, nuevo.precio),
        costo = r(actual.costo, base.costo, nuevo.costo),
        ganancia = r(actual.ganancia, base.ganancia, nuevo.ganancia),
        descTipo = r(actual.descTipo, base.descTipo, nuevo.descTipo),
        descValor = r(actual.descValor, base.descValor, nuevo.descValor),
        familiaEspecial = r(actual.familiaEspecial, base.familiaEspecial, nuevo.familiaEspecial),
    )
}

/** Precio escrito en pesos, entre $1 y $100.000.000 (`validar` del precio en la web); null si no es válido. */
fun leerPrecio(texto: String): Long? = leerPesos(texto).aPesos()?.takeIf { it in 1..100_000_000 }

/** Errores por campo y los cambios a enviar (solo los campos que se tocaron). */
class Preparado(val errores: Map<String, String>, val cambios: Cambios.() -> Unit, val vacio: Boolean)

/**
 * Valida y arma los cambios del detalle. Solo cuenta lo que difiere de `base` (con qué abrió el detalle), como la web,
 * que guarda solo el campo editado. Con la nota de pedido generada (`soloPedido`) se corrigen la cantidad, las
 * medidas, hoja o vano, la descripción y la observación.
 */
fun prepararCambios(q: Cotizacion, i: Int, base: CamposItem, f: CamposItem, soloPedido: Boolean, ocultarCostos: Boolean): Preparado {
    val s = q.solicitudes[i]
    val l: Linea? = lineaDe(q, i)
    val familia = familiaItem(s, l?.producto?.familia, rechazoDe(q, i))
    val libre = esLibre(s)
    val especial = esPersonalizado(s)
    val e = linkedMapOf<String, String>()
    val ops = mutableListOf<Cambios.() -> Unit>()
    fun cambio(a: String, b: String) = a.trim() != b.trim()

    if (cambio(f.cantidad, base.cantidad)) {
        val n = f.cantidad.trim().toIntOrNull()
        if (!Limites.cantidadValida(n)) e["cantidad"] = ERROR_CANTIDAD else ops += { cantidad(i, n!!) }
    }
    if (!libre) {
        if (familia == "PUERTA" && cambio(f.ancho, base.ancho)) {
            // Una puerta no queda sin ancho (`validar` del ancho en la web).
            val m = leerMedida(f.ancho.trim(), familia, CampoMedida.ANCHO)
            if (m == null) e["ancho"] = Limites.errorMedida(CampoMedida.ANCHO, familia) else ops += { itemNumero(i, "ancho", m) }
        }
        if (cambio(f.alto, base.alto)) {
            val m = leerMedida(f.alto.trim(), familia)
            if (m == null) e["alto"] = Limites.errorMedida(CampoMedida.ALTO, familia) else ops += { itemNumero(i, "alto", m) }
        }
        if (familia != "PUERTA" && cambio(f.medida, base.medida)) ops += { itemTexto(i, "medida", f.medida) }
        val tipo = f.tipo
        if (tipo != null && tipo != base.tipo) ops += { tipoMedida(i, tipo) }
    }
    if (cambio(f.descripcion, base.descripcion)) {
        val nueva = descripcionAGuardar(q, i, f.descripcion)
        if (nueva != s.descripcion?.ifEmpty { null }) ops += { itemTexto(i, "descripcion", nueva) }
    }
    if (cambio(f.observaciones, base.observaciones)) ops += { itemTexto(i, "observaciones", f.observaciones) }

    if (!soloPedido) {
        if (cambio(f.modelo, base.modelo)) {
            if (especial && f.modelo.isBlank()) e["modelo"] = ERROR_NOMBRE_ESPECIAL else ops += { itemTexto(i, "modelo", f.modelo) }
        }
        if (!libre && cambio(f.madera, base.madera)) {
            if (especial && f.madera.isBlank()) e["madera"] = ERROR_MADERA_ESPECIAL else ops += { itemTexto(i, "madera", f.madera) }
        }
        if (cambio(f.precio, base.precio)) {
            if (f.precio.isBlank()) {
                if (especial) e["precio"] = ERROR_PRECIO_PERSONALIZADO else ops += { itemNumero(i, "precioUnitario", null) }
            } else {
                val n = leerPrecio(f.precio)
                if (n == null) e["precio"] = ERROR_PRECIO else ops += { itemNumero(i, "precioUnitario", n) }
            }
        }
        if (especial && !libre && !ocultarCostos && cambio(f.costo, base.costo)) {
            if (f.costo.isBlank()) ops += { itemNumero(i, "costoFabrica", null) }
            else {
                val n = leerPrecio(f.costo)
                if (n == null) e["costo"] = ERROR_COSTO else ops += { itemNumero(i, "costoFabrica", n) }
            }
        }
        if (l != null && !especial && !ocultarCostos && cambio(f.ganancia, base.ganancia)) {
            val problema = errorMargenTexto(f.ganancia)
            if (problema != null) e["ganancia"] = problema
            else {
                val nuevo = leerPorcentajeConSigno(f.ganancia)
                val antes = leerPorcentajeConSigno(base.ganancia)
                if (antes.isNaN() || abs(nuevo - antes) >= 0.001) ops += { itemNumero(i, "margen", porcentajeAMargen(nuevo)) }
            }
        }
        if (f.descTipo != base.descTipo || cambio(f.descValor, base.descValor)) {
            val texto = f.descValor.trim()
            val problema = errorDescuentoItem(f.descTipo, texto, l?.precioUnitario ?: s.precioUnitario ?: Long.MAX_VALUE)
            if (problema != null) e["descuento"] = problema
            else {
                // Vacío o 0 no quita el descuento: lo quita «Quitar descuento» (descuento-item.tsx).
                val nuevo = descuentoEscrito(f.descTipo, texto)
                val guardado = s.descuento
                if (nuevo != null && !(guardado?.tipo == nuevo.tipo && abs(guardado.valor - nuevo.valor) < 0.001))
                    ops += { descuentoItem(i, nuevo) }
            }
        }
        if (especial && f.familiaEspecial != base.familiaEspecial) ops += { personalizado(i, f.familiaEspecial) }
    }
    return Preparado(e, { ops.forEach { it() } }, ops.isEmpty())
}
