package cl.puertasneltume.cotizador.despachos

import cl.puertasneltume.cotizador.comun.enMiles
import cl.puertasneltume.cotizador.comun.maximoExportacion
import cl.puertasneltume.cotizador.nucleo.modelo.Despacho
import cl.puertasneltume.cotizador.nucleo.modelo.EtapaDespacho
import cl.puertasneltume.cotizador.nucleo.modelo.NotaDespacho
import cl.puertasneltume.cotizador.nucleo.reglas.EtapaProduccion
import cl.puertasneltume.cotizador.nucleo.reglas.plural
import cl.puertasneltume.cotizador.nucleo.reglas.sinTransportista

// Textos de Despachos que solo usa la app. Los de la fila que también tiene la web (facturación, salida, nota y lo que
// va bajo el despacho) están en el núcleo, con vectores: nucleo/reglas/Despachos.kt.

/** Los cinco pasos de un pedido, en el orden de `etapa.pasos`. */
val PASOS_DESPACHO = listOf("Nota de pedido", "Producción", "Lista para despacho", "Despachada", "Completada")

const val TITULO_DESPACHOS = "Despachos"
const val BAJADA_DESPACHOS = "Pedidos con nota de pedido: despacho, facturación y estado. Solo para la tienda."

/** «1 pedido» o «12 pedidos». */
fun conteoPedidos(n: Int) = plural(n, "pedido")

/** «Sin iniciar», «En producción» o «Producción terminada»: la etapa de una nota en palabras. */
fun etapaNota(n: NotaDespacho) = (EtapaProduccion.entries.firstOrNull { it.name.lowercase() == n.etapa } ?: EtapaProduccion.PENDIENTE).etiqueta

/** La dirección de despacho o «Sin dirección». */
fun textoDireccion(d: Despacho) = d.direccion?.takeIf { it.isNotBlank() } ?: "Sin dirección"

/** El transportista o «Sin transportista». */
fun textoTransporte(d: Despacho) = d.transporte?.takeIf { !sinTransportista(it) }?.trim() ?: "Sin transportista"

/** Lo que lee un lector de pantalla sobre la línea de pasos: «Paso 2 de 5: Producción. …» o «Pedido completo. …». */
fun textoAccesibleEtapa(e: EtapaDespacho) =
    if (e.actual >= PASOS_DESPACHO.size) "Pedido completo. ${e.falta}"
    else "Paso ${e.actual + 1} de ${PASOS_DESPACHO.size}: ${e.etiqueta}. ${e.falta}"

/** La confirmación de «Registrar despacho» con el transportista escrito en el formulario. */
fun confirmacionConTransportista(confirmacion: String, transportista: String) = confirmacion.replace("{transportista}", transportista.trim())

/** Título de la ficha: «Pedido N° 412». */
fun tituloPedido(numero: Int?) = "Pedido N° ${numero ?: "—"}"

/** Las opciones de orden: clave de la API (ascendente) y la columna. Con «-» delante, descendente. */
val ORDENES = listOf("pedido" to "Pedido", "cliente" to "Cliente", "salida" to "Salida", "etapa" to "Etapa")

/** Próximo orden al tocar una columna: ascendente, descendente y vuelta al de prioridad (null). */
fun siguienteOrden(actual: String?, columna: String): String? = when (actual) {
    columna -> "-$columna"
    "-$columna" -> null
    else -> columna
}

/** «Hay 7.300 pedidos con estos filtros…»: el texto de la web sobre los botones de las partes del archivo. */
fun textoPartesDespachos(total: Int, partes: Int) =
    "Hay ${enMiles(total)} pedidos con estos filtros y un archivo de Excel admite $maximoExportacion. " +
        "Descárgalos en $partes partes, en el orden del listado, o acota «Programada desde» y «Programada hasta» para un archivo por período."
