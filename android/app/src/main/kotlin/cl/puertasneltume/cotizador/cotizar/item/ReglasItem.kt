package cl.puertasneltume.cotizador.cotizar.item

import cl.puertasneltume.cotizador.nucleo.api.Cambios
import cl.puertasneltume.cotizador.nucleo.modelo.Cotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.DescuentoItem
import cl.puertasneltume.cotizador.nucleo.modelo.EstadoCotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.Linea
import cl.puertasneltume.cotizador.nucleo.modelo.Rechazo
import cl.puertasneltume.cotizador.nucleo.modelo.TipoMedida
import cl.puertasneltume.cotizador.nucleo.reglas.ahorroLinea
import cl.puertasneltume.cotizador.nucleo.reglas.conDescuentoItem
import cl.puertasneltume.cotizador.nucleo.reglas.descripcionItem
import cl.puertasneltume.cotizador.nucleo.reglas.esLibre
import cl.puertasneltume.cotizador.nucleo.reglas.esPersonalizado
import cl.puertasneltume.cotizador.nucleo.reglas.familiaEspecial
import cl.puertasneltume.cotizador.nucleo.reglas.jsTexto
import cl.puertasneltume.cotizador.nucleo.reglas.lineaDe
import cl.puertasneltume.cotizador.nucleo.reglas.origenMargen
import cl.puertasneltume.cotizador.nucleo.reglas.margenEstandar
import cl.puertasneltume.cotizador.nucleo.reglas.textoMargen
import cl.puertasneltume.cotizador.nucleo.reglas.SIN_CATALOGO
import cl.puertasneltume.cotizador.nucleo.reglas.pesos
import cl.puertasneltume.cotizador.nucleo.reglas.porcentaje
import cl.puertasneltume.cotizador.nucleo.reglas.precioConDescuento

// Acciones y textos del ítem que la app repite de la web (cotizacion-panel.tsx, descuento-item.tsx, margenes.tsx y
// cotizador.tsx), con su texto exacto.

/** Motivo por el que el ítem i quedó pendiente, si lo está. */
fun rechazoDe(q: Cotizacion, i: Int): Rechazo? = q.incompletos.firstOrNull { it.indice == i }?.rechazo

const val ERROR_PRECIO_ESPECIAL = "Escribe el precio unitario sin IVA en pesos, entre $1 y $100.000.000."
const val AYUDA_MEDIDA_NO_DISPONIBLE = "Esa medida no está en la lista de fábrica. Si no tienes el precio, pídelo antes de cotizar."

/** «Cotizar como especial»: un pendiente con modelo que el catálogo no tiene, mientras la cotización es editable. */
fun puedeCotizarEspecial(q: Cotizacion, i: Int, editable: Boolean): Boolean {
    val r = rechazoDe(q, i) ?: return false
    return editable && !q.solicitudes.getOrNull(i)?.modelo.isNullOrEmpty() && r.tipo in SIN_CATALOGO
}

/** «Cotizar como ítem libre»: lo que no es carpintería (una bebida, la instalación), sin fábrica. */
fun puedeCotizarLibre(q: Cotizacion, i: Int, editable: Boolean) =
    puedeCotizarEspecial(q, i, editable) && rechazoDe(q, i)?.tipo == "modelo_desconocido"

/** Resultado de una acción con un precio escrito: el error, o los cambios a enviar. */
class AccionItem(val error: String?, val cambios: (Cambios.() -> Unit)?)

/**
 * Cotiza un pendiente como especial (con la familia de `familiaEspecial`) o como ítem libre. El precio escrito va junto
 * con la familia; sin precio, el especial queda con la familia y el precio se escribe después. El ítem libre lo exige.
 */
fun cotizarComo(q: Cotizacion, i: Int, precioTexto: String, libre: Boolean): AccionItem {
    val s = q.solicitudes[i]
    val familia = if (libre) "OTRO" else familiaEspecial(rechazoDe(q, i), s)
    if (precioTexto.isBlank()) {
        return if (libre) AccionItem(ERROR_PRECIO_ESPECIAL, null) else AccionItem(null) { personalizado(i, familia) }
    }
    val precio = leerPrecio(precioTexto) ?: return AccionItem(ERROR_PRECIO_ESPECIAL, null)
    return AccionItem(null) {
        personalizado(i, familia)
        itemNumero(i, "precioUnitario", precio)
    }
}

// --- Medida -----------------------------------------------------------------------------------------------

const val RECTIFICAR_MEDIDA = "Rectificar si la medida corresponde a hoja o vano."

/** Puerta cotizada sin decir si la medida es de hoja o de vano: se ofrece dejarlo como observación. */
fun avisoRectificar(q: Cotizacion, i: Int): Boolean {
    val s = q.solicitudes.getOrNull(i) ?: return false
    return lineaDe(q, i)?.producto?.familia == "PUERTA" && (s.tipoMedida ?: TipoMedida.NO_ESPECIFICADO) == TipoMedida.NO_ESPECIFICADO
}

/** «Agregar como observación»: solo si la observación aún no lo dice. */
fun ofreceRectificar(q: Cotizacion, i: Int) =
    avisoRectificar(q, i) && q.solicitudes[i].observaciones?.contains(RECTIFICAR_MEDIDA) != true

fun observacionConRectificar(observaciones: String?) =
    listOfNotNull(observaciones?.takeIf { it.isNotEmpty() }, RECTIFICAR_MEDIDA).joinToString(" ")

// --- Descuento especial del ítem (descuento-item.tsx) -----------------------------------------------------

// `errorDescuentoItem` y `descuentoEscrito` vienen del núcleo (reglas/DescuentoEscrito.kt).

/** Lo guardado de ese tipo, para el campo (vacío si el guardado es del otro tipo o no hay). */
fun textoDescuentoGuardado(d: DescuentoItem?, tipo: String) = when {
    d == null || d.tipo != tipo -> ""
    d.esPorcentaje -> jsTexto(d.valor).replace('.', ',')
    else -> d.valor.toLong().toString()
}

/** Resumen bajo el descuento: precio original, lo descontado, el precio final y el ahorro de la línea. */
fun resumenDescuento(l: Linea): String {
    val d = l.descuentoItem
    if (!conDescuentoItem(l) || d == null) return "Sin descuento: mantiene su precio de ${pesos(l.precioUnitario)} por unidad. Los demás ítems no cambian."
    val unitario = l.descuentoUnitario ?: 0
    val descontado = if (d.esPorcentaje) "${porcentaje(d.valor)} (−${pesos(unitario)} c/u)" else "−${pesos(unitario)} c/u"
    return "Precio original ${pesos(l.precioUnitario)} · Descuento $descontado · Precio con descuento ${pesos(precioConDescuento(l))} · " +
        "Ahorro ${pesos(ahorroLinea(l))}${if (l.cantidad > 1) " en ${l.cantidad} unidades" else ""}"
}

// --- Ganancia de la línea (margenes.tsx) ------------------------------------------------------------------

/** «Ganancia estándar: 85 % · Ganancia aplicada: 42 % · cambiada a mano en esta línea», como `MargenLinea` de la web. */
fun textoGananciaAplicada(q: Cotizacion, l: Linea): String? {
    val reglas = q.reglas
    val estandar = margenEstandar(l.producto, reglas?.ajuste ?: 0.25, reglas?.margenes)
    return textoMargen(estandar, l.margen ?: estandar, origenMargen(l, q.margenCotizacion))
}

/** El botón que devuelve la línea a la ganancia por defecto. */
fun textoVolverGanancia(q: Cotizacion) =
    if (q.margenCotizacion != null) "Usar la ganancia de la cotización" else "Usar la ganancia estándar"

// --- Quitar (cotizador.tsx) -------------------------------------------------------------------------------

const val TITULO_QUITAR = "Quitar ítem"

fun mensajeQuitar(q: Cotizacion, i: Int): String =
    "¿Quitar «${descripcionItem(q, i)}» de la cotización?" +
        if (q.estado == EstadoCotizacion.EMITIDA) "\n\nSe creará un nuevo borrador; el PDF emitido se conserva." else ""

// --- Hoja o vano para varias puertas ----------------------------------------------------------------------

/** «Las 3 puertas pendientes:» va en la primera puerta sin hoja ni vano, cuando son varias. */
fun textoTodasPendientes(pendientes: List<Int>, i: Int): String? =
    if (pendientes.size > 1 && pendientes.first() == i) "Las ${pendientes.size} puertas pendientes:" else null

// --- Tarjeta del ítem (cotizacion-panel.tsx, fila del producto) -------------------------------------------

/** Título de la tarjeta: un especial o ítem libre se titula con su nombre; los demás, con su descripción. */
fun tituloTarjeta(q: Cotizacion, i: Int): String {
    val s = q.solicitudes[i]
    return if (esPersonalizado(s)) s.modelo?.takeIf { it.isNotEmpty() } ?: "Producto personalizado" else descripcionItem(q, i)
}

/** Bajo el título: qué clase de producto es o, en uno del catálogo, su código. */
fun subtituloTarjeta(q: Cotizacion, i: Int): String {
    val s = q.solicitudes[i]
    return when {
        esLibre(s) -> "Otro cargo · no va a fábrica"
        esPersonalizado(s) -> "Producto especial · fuera de catálogo${s.madera?.takeIf { it.isNotEmpty() }?.let { " · $it" } ?: ""}"
        else -> lineaDe(q, i)?.producto?.codigo?.takeIf { it.isNotEmpty() } ?: "Pendiente de completar"
    }
}

const val FALTA_CONFIRMAR_MEDIDA = "Falta confirmar la medida"
const val PREGUNTA_HOJA_VANO = "¿La medida solicitada corresponde a la hoja o al vano?"
const val AYUDA_HOJA_VANO = "Hoja: la puerta misma. Vano: el hueco del muro donde va instalada."
const val MEDIDA_NO_ESPECIFICADA = "Tipo de medida no especificado en esta cotización."
