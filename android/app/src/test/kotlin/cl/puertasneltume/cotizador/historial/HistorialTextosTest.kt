package cl.puertasneltume.cotizador.historial

import cl.puertasneltume.cotizador.comun.textoBotonParte
import cl.puertasneltume.cotizador.nucleo.reglas.ParteArchivo
import cl.puertasneltume.cotizador.nucleo.reglas.partesArchivo
import cl.puertasneltume.cotizador.nucleo.api.JsonNeltume
import cl.puertasneltume.cotizador.nucleo.modelo.EstadoCotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.Fabrica
import cl.puertasneltume.cotizador.nucleo.modelo.FacturacionResumen
import cl.puertasneltume.cotizador.nucleo.modelo.Listado
import cl.puertasneltume.cotizador.nucleo.modelo.NotaResumen
import cl.puertasneltume.cotizador.nucleo.modelo.ResumenCotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.TipoDocumento
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

/** Textos y reglas de la fila del historial y la exportación, contra los de historial.tsx y actividad.tsx. */
class HistorialTextosTest {
    private val fila: ResumenCotizacion = JsonNeltume.decodeFromString(
        Listado.serializer(),
        javaClass.getResource("/contrato/respuestas/listado.json")!!.readText(),
    ).cotizaciones.first()

    @Test fun partesComoLaWeb() {
        assertNull(partesArchivo(5000))
        assertEquals(listOf(ParteArchivo(1, 1, 5000), ParteArchivo(2, 5001, 7300)), partesArchivo(7300))
        assertEquals("Parte 2: 5.001 a 7.300", textoBotonParte(ParteArchivo(2, 5001, 7300)))
        assertEquals(
            "Hay 7.300 cotizaciones con estos filtros y un archivo de Excel admite 5.000. Descárgalas en 2 partes, de la más " +
                "reciente a la más antigua, o acota «Desde» y «Hasta» para un archivo por período.",
            textoPartes(7300, 2),
        )
    }

    @Test fun gruposEnElOrdenDelListado() {
        val nov = fila.copy(id = "a", fecha = "2026-11-17T20:09:53.515Z")
        val oct = fila.copy(id = "b", fecha = "2026-10-02T15:00:00Z")
        val nov2 = fila.copy(id = "c", fecha = "2026-11-03T15:00:00Z")
        val g = gruposPorMes(listOf(nov, oct, nov2))
        assertEquals(listOf("Noviembre de 2026", "Octubre de 2026", "Noviembre de 2026"), g.map { it.first })
        assertEquals(listOf("a"), g[0].second.map { it.id })
    }

    @Test fun metaConItemsPendientesYNotas() {
        assertEquals("2 ítems · Nota N° 577 · Panguipulli", metaFila(fila))
        val varias = fila.copy(
            pendientes = 1,
            notas = listOf(NotaResumen(577, Fabrica.PANGUIPULLI), NotaResumen(59, Fabrica.SANTIAGO, anulada = true)),
        )
        assertEquals("2 ítems · 1 pendiente · Notas N° 577 · Panguipulli, N° 59 · Santiago (anulada)", metaFila(varias))
    }

    @Test fun documentoYPago() {
        assertEquals("Boleta", documentoFila(fila))
        assertEquals("Factura", documentoFila(fila.copy(facturacion = FacturacionResumen(tipo = TipoDocumento.FACTURA))))
        assertNull(documentoFila(fila.copy(estado = EstadoCotizacion.EMITIDA)))
        assertEquals("Pago 50 % · $576.307", pagoFila(fila))
        assertEquals("Sin pagos", pagoFila(fila.copy(pagado = 0)))
        assertNull(pagoFila(fila.copy(estado = EstadoCotizacion.BORRADOR)))
    }

    /** Lo que da `toLocaleString('es-CL', …)` de actividad.tsx en Node (ICU 78). */
    @Test fun fechaDeLaActividadComoEsCl() {
        assertEquals("4 sept 2026, 11:07 p. m.", fechaHoraActividad("2026-09-05T03:07:00Z"))
        assertEquals("5 sept 2026, 12:05 a. m.", fechaHoraActividad("2026-09-05T04:05:00Z"))
        assertEquals("5 jun 2026, 12:00 p. m.", fechaHoraActividad("2026-06-05T16:00:00Z"))
        assertEquals("1 may 2026, 08:00 a. m.", fechaHoraActividad("2026-05-01T12:00:00Z"))
    }
}
