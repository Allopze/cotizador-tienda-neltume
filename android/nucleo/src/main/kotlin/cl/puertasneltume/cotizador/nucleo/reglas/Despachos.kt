package cl.puertasneltume.cotizador.nucleo.reglas

import cl.puertasneltume.cotizador.nucleo.modelo.Despacho
import cl.puertasneltume.cotizador.nucleo.modelo.FacturacionDespacho
import cl.puertasneltume.cotizador.nucleo.modelo.NotaDespacho
import cl.puertasneltume.cotizador.nucleo.modelo.TipoDocumento

// Textos de una fila de Despachos (src/negocio/despachos.ts), cubiertos por los vectores de paridad. Solo dan formato a
// lo que manda el servidor: la etapa, lo que falta, los indicadores y la acción principal vienen calculados en la fila.

/** `[a, b].filter(Boolean)` de JavaScript: quita null y el texto vacío (un texto con espacios se queda). */
private fun conTexto(vararg v: String?) = v.filterNotNull().filter { it.isNotEmpty() }

/** «Boleta», «Factura · Razón social · RUT» o «Sin definir» (`textoFacturacionFila`). */
fun textoFacturacionFila(f: FacturacionDespacho): String = when (f.documento) {
    TipoDocumento.BOLETA -> "Boleta"
    TipoDocumento.FACTURA -> conTexto("Factura", f.receptor?.razonSocial, f.receptor?.rut).joinToString(" · ")
    null -> "Sin definir"
}

/** «Facturada N° 123» o «Facturada»; null si sigue pendiente (`textoFacturada`). */
fun textoFacturada(f: FacturacionDespacho): String? =
    if (f.estado == "facturada") "Facturada${f.identificadorExterno?.takeIf { it.isNotEmpty() }?.let { " N° $it" } ?: ""}" else null

/** Dirección y comuna del receptor de la factura («Camino 4, Pucón»); vacío si no es factura (`lugarReceptorFila`). */
fun lugarReceptorFila(f: FacturacionDespacho): String =
    if (f.documento == TipoDocumento.FACTURA) conTexto(f.receptor?.direccion, f.receptor?.comuna).joinToString(", ") else ""

/** Lo que va bajo la dirección de despacho: «destino · entrega comprometida» (`textoBajoDespacho`). */
fun textoBajoDespacho(d: Despacho): String = conTexto(d.destino, d.entregaComprometida).joinToString(" · ")

/** «02-12-2026» desde un día (YYYY-MM-DD) o un instante, en la fecha de Chile (`diaMesAnio`). */
fun diaMesAnio(fecha: String): String =
    Fechas.chilena(if (Regex("""^\d{4}-\d{2}-\d{2}$""").matches(fecha)) fecha else Fechas.local(fecha))

/** «Salió 02-12-2026» (ya despachado), «Sale 09-12-2026» (programado) o «—» (`textoSalida`). */
fun textoSalida(d: Despacho): String = when {
    !d.fechaSalida.isNullOrEmpty() -> "Salió ${diaMesAnio(d.fechaSalida)}"
    !d.fechaProgramada.isNullOrEmpty() -> "Sale ${diaMesAnio(d.fechaProgramada)}"
    else -> "—"
}

/** «NP 577 · Panguipulli» (sin fábrica: «NP 577») (`textoNotaFila`). */
fun textoNotaFila(n: NotaDespacho): String = "NP ${n.numero}${n.fabrica?.let { " · ${nombreFabrica[it]}" } ?: ""}"
