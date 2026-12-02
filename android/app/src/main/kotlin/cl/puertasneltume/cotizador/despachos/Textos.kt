package cl.puertasneltume.cotizador.despachos

import cl.puertasneltume.cotizador.nucleo.modelo.Despacho
import cl.puertasneltume.cotizador.nucleo.modelo.EtapaDespacho
import cl.puertasneltume.cotizador.nucleo.modelo.FacturacionDespacho
import cl.puertasneltume.cotizador.nucleo.modelo.NotaDespacho
import cl.puertasneltume.cotizador.nucleo.modelo.TipoDocumento
import cl.puertasneltume.cotizador.nucleo.reglas.EtapaProduccion
import cl.puertasneltume.cotizador.nucleo.reglas.Fechas
import cl.puertasneltume.cotizador.nucleo.reglas.nombreFabrica
import cl.puertasneltume.cotizador.nucleo.reglas.plural
import cl.puertasneltume.cotizador.nucleo.reglas.sinTransportista

// Textos de una fila de Despachos (PLAN_DESPACHOS.md §6, los mismos de src/app/despachos). Solo dan formato a lo que
// manda el servidor: la etapa, lo que falta, los indicadores y la acción principal vienen calculados en cada fila.

/** Los cinco pasos de un pedido, en el orden de `etapa.pasos`. */
val PASOS_DESPACHO = listOf("Nota de pedido", "Producción", "Lista para despacho", "Despachada", "Completada")

const val TITULO_DESPACHOS = "Despachos"
const val BAJADA_DESPACHOS = "Pedidos con nota de pedido: despacho, facturación y estado. Solo para la tienda."

/** «1 pedido» o «12 pedidos». */
fun conteoPedidos(n: Int) = plural(n, "pedido")

/** «NP 577 · Panguipulli» (sin fábrica: «NP 577»). */
fun textoNota(n: NotaDespacho) = "NP ${n.numero}${n.fabrica?.let { " · ${nombreFabrica[it]}" } ?: ""}"

/** «Sin iniciar», «En producción» o «Producción terminada»: la etapa de una nota en palabras. */
fun etapaNota(n: NotaDespacho) = (EtapaProduccion.entries.firstOrNull { it.name.lowercase() == n.etapa } ?: EtapaProduccion.PENDIENTE).etiqueta

/** «Boleta», «Factura · razón social · RUT», «Sin definir» o «Facturada N° 123». */
fun textoFacturacion(f: FacturacionDespacho): String = when {
    f.estado == "facturada" -> "Facturada${f.identificadorExterno?.takeIf { it.isNotBlank() }?.let { " N° $it" } ?: ""}"
    f.documento == TipoDocumento.BOLETA -> "Boleta"
    f.documento == TipoDocumento.FACTURA ->
        listOfNotNull("Factura", f.receptor?.razonSocial, f.receptor?.rut).filter { it.isNotBlank() }.joinToString(" · ")
    else -> "Sin definir"
}

/** La dirección de despacho o «Sin dirección». */
fun textoDireccion(d: Despacho) = d.direccion?.takeIf { it.isNotBlank() } ?: "Sin dirección"

/** El transportista o «Sin transportista». */
fun textoTransporte(d: Despacho) = d.transporte?.takeIf { !sinTransportista(it) }?.trim() ?: "Sin transportista"

/** «Salió 02-12-2026» (ya despachado), «Sale 09-12-2026» (programado) o «—». */
fun textoSalida(d: Despacho): String = when {
    !d.fechaSalida.isNullOrBlank() -> "Salió ${Fechas.chilena(Fechas.local(d.fechaSalida!!))}"
    !d.fechaProgramada.isNullOrBlank() -> "Sale ${Fechas.chilena(d.fechaProgramada!!)}"
    else -> "—"
}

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
