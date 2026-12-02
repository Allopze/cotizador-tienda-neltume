package cl.puertasneltume.cotizador.cotizar.item

import cl.puertasneltume.cotizador.nucleo.api.Cambios
import cl.puertasneltume.cotizador.nucleo.modelo.Cotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.DescuentoItem
import cl.puertasneltume.cotizador.nucleo.modelo.EstadoCotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.Linea
import cl.puertasneltume.cotizador.nucleo.modelo.Rechazo
import cl.puertasneltume.cotizador.nucleo.modelo.TipoMedida
import cl.puertasneltume.cotizador.nucleo.reglas.OrigenMargen
import cl.puertasneltume.cotizador.nucleo.reglas.aPesos
import cl.puertasneltume.cotizador.nucleo.reglas.ahorroLinea
import cl.puertasneltume.cotizador.nucleo.reglas.conDescuentoItem
import cl.puertasneltume.cotizador.nucleo.reglas.conDosDecimales
import cl.puertasneltume.cotizador.nucleo.reglas.descripcionItem
import cl.puertasneltume.cotizador.nucleo.reglas.familiaEspecial
import cl.puertasneltume.cotizador.nucleo.reglas.jsTexto
import cl.puertasneltume.cotizador.nucleo.reglas.leerPesos
import cl.puertasneltume.cotizador.nucleo.reglas.leerPorcentaje
import cl.puertasneltume.cotizador.nucleo.reglas.lineaDe
import cl.puertasneltume.cotizador.nucleo.reglas.margenAPorcentaje
import cl.puertasneltume.cotizador.nucleo.reglas.origenMargen
import cl.puertasneltume.cotizador.nucleo.reglas.pesos
import cl.puertasneltume.cotizador.nucleo.reglas.porcentaje
import cl.puertasneltume.cotizador.nucleo.reglas.precioConDescuento

// Acciones y textos del ítem que la app repite de la web (cotizacion-panel.tsx, descuento-item.tsx, margenes.tsx y
// cotizador.tsx), con su texto exacto.

/** Motivo por el que el ítem i quedó pendiente, si lo está. */
fun rechazoDe(q: Cotizacion, i: Int): Rechazo? = q.incompletos.firstOrNull { it.indice == i }?.rechazo

/** Rechazos de algo que el catálogo no tiene: se cotizan como especial (`SIN_CATALOGO`, src/negocio/personalizados.ts). */
val SIN_CATALOGO = setOf("modelo_desconocido", "madera_desconocida", "madera_no_disponible", "medida_no_disponible")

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

private fun leerDescuento(tipo: String, texto: String) = if (tipo == "porcentaje") leerPorcentaje(texto) else leerPesos(texto)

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

/** Descuento que se guarda con lo escrito (ya validado): vacío o 0 no guarda nada; un porcentaje lleva dos decimales. */
fun descuentoEscrito(tipo: String, texto: String): DescuentoItem? {
    val valor = leerDescuento(tipo, texto)
    if (valor.isNaN() || valor == 0.0) return null
    return DescuentoItem(tipo, if (tipo == "porcentaje") Math.round(valor * 100) / 100.0 else valor)
}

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

private val ORIGEN = mapOf(
    OrigenMargen.LINEA to " · cambiada a mano en esta línea",
    OrigenMargen.COTIZACION to " · cambiada a mano para toda la cotización",
    OrigenMargen.PRECIO to " · según el precio unitario fijado a mano",
    OrigenMargen.CATEGORIA to "",
)

/** «Ganancia aplicada: 42 % · cambiada a mano en esta línea» (la web antepone la estándar, que la app no calcula). */
fun textoGananciaAplicada(q: Cotizacion, l: Linea): String? = l.margen?.let {
    "Ganancia aplicada: ${porcentaje(margenAPorcentaje(it))}${ORIGEN.getValue(origenMargen(l, q.margenCotizacion))}"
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
