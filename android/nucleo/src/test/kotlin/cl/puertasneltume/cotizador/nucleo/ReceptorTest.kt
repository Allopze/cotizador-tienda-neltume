package cl.puertasneltume.cotizador.nucleo

import cl.puertasneltume.cotizador.nucleo.modelo.Cotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.Despacho
import cl.puertasneltume.cotizador.nucleo.modelo.EstadoCotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.Fabrica
import cl.puertasneltume.cotizador.nucleo.modelo.NotaPedido
import cl.puertasneltume.cotizador.nucleo.modelo.SolicitudItem
import cl.puertasneltume.cotizador.nucleo.reglas.exigeReceptor
import cl.puertasneltume.cotizador.nucleo.reglas.muestraReceptor
import cl.puertasneltume.cotizador.nucleo.reglas.receptorCompleto
import org.junit.Test
import kotlin.test.assertEquals

// Cuándo la app pide «Datos de quien recibe»: lo mismo que `exigeReceptor` y `muestraReceptor` de src/negocio/receptor.ts
// (cubiertas en tests/receptor.test.ts). La validación del RUT y del celular es del servidor.
class ReceptorTest {
    private fun item(f: Fabrica?) = SolicitudItem(modelo = "MOLCO", madera = "PINO OREGON", cantidad = 1, fabrica = f)
    private fun cotizacion(items: List<Fabrica?>, notas: List<Fabrica?> = emptyList()) = Cotizacion(
        id = "x",
        estado = EstadoCotizacion.APROBADA,
        actualizada = "",
        solicitudes = items.map(::item),
        notas = notas.mapIndexed { i, f -> NotaPedido(numero = 577 + i, fabrica = f) },
    )

    @Test
    fun soloPanguipulliLoExige() {
        assertEquals(true, exigeReceptor(Fabrica.PANGUIPULLI))
        assertEquals(false, exigeReceptor(Fabrica.SANTIAGO))
        assertEquals(false, exigeReceptor(null))
    }

    @Test
    fun laSeccionSeMuestraConNotaOItemDePanguipulli() {
        assertEquals(false, muestraReceptor(cotizacion(listOf(null))))
        assertEquals(true, muestraReceptor(cotizacion(listOf(Fabrica.SANTIAGO, Fabrica.PANGUIPULLI))))
        assertEquals(false, muestraReceptor(cotizacion(listOf(Fabrica.PANGUIPULLI), notas = listOf(Fabrica.SANTIAGO))))
        assertEquals(true, muestraReceptor(cotizacion(emptyList(), notas = listOf(Fabrica.PANGUIPULLI))))
    }

    @Test
    fun completoConLosTresDatos() {
        assertEquals(false, receptorCompleto(null))
        assertEquals(false, receptorCompleto(Despacho(recibeNombre = "Ana Soto", recibeRut = "11111111-1")))
        assertEquals(true, receptorCompleto(Despacho(recibeNombre = "Ana Soto", recibeRut = "11111111-1", recibeTelefono = "+56912345678")))
    }
}
