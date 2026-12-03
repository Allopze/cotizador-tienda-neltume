package cl.puertasneltume.cotizador.nucleo.reglas

import cl.puertasneltume.cotizador.nucleo.modelo.Cotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.Despacho
import cl.puertasneltume.cotizador.nucleo.modelo.Fabrica

// Datos de quien recibe (src/negocio/receptor.ts): los exige solo la nota de pedido de Panguipulli. El servidor valida
// el RUT y el celular y los guarda normalizados; la app solo decide cuándo pedirlos.

/** `exigeReceptor`: las notas de pedido que llevan «Datos de quien recibe». */
fun exigeReceptor(fabrica: Fabrica?) = fabrica == Fabrica.PANGUIPULLI

/** `muestraReceptor`: alguna nota es de Panguipulli o, antes de generarlas, algún ítem ya va a Panguipulli. */
fun muestraReceptor(q: Cotizacion) =
    if (q.notas.isNotEmpty()) q.notas.any { exigeReceptor(it.fabrica) } else q.solicitudes.any { exigeReceptor(it.fabrica) }

/** Los tres datos están guardados (el servidor solo guarda valores válidos). */
fun receptorCompleto(d: Despacho?) =
    !d?.recibeNombre.isNullOrBlank() && !d?.recibeRut.isNullOrBlank() && !d?.recibeTelefono.isNullOrBlank()
