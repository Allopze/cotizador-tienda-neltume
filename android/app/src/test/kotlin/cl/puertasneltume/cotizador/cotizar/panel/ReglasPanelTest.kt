package cl.puertasneltume.cotizador.cotizar.panel

import cl.puertasneltume.cotizador.nucleo.api.JsonNeltume
import cl.puertasneltume.cotizador.nucleo.modelo.Cotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.Detalle
import cl.puertasneltume.cotizador.nucleo.modelo.EstadoCotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.Fabrica
import cl.puertasneltume.cotizador.nucleo.modelo.Numeracion
import cl.puertasneltume.cotizador.nucleo.modelo.ReceptorFacturacion
import cl.puertasneltume.cotizador.nucleo.reglas.Serie
import cl.puertasneltume.cotizador.nucleo.reglas.errorCantidadFlete
import cl.puertasneltume.cotizador.nucleo.reglas.errorDescuento
import cl.puertasneltume.cotizador.nucleo.reglas.errorNumeroManual
import cl.puertasneltume.cotizador.nucleo.reglas.errorNumeroNuevo
import cl.puertasneltume.cotizador.nucleo.reglas.errorUnitarioFlete
import cl.puertasneltume.cotizador.nucleo.reglas.receptorAGuardar
import cl.puertasneltume.cotizador.nucleo.reglas.serieDe
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** Reglas del panel de la cotización que la app repite de la web (flete, modificar, menú, números, documentos). */
class ReglasPanelTest {
    private fun cotizacion(nombre: String): Cotizacion = JsonNeltume.decodeFromString(
        Detalle.serializer(),
        javaClass.getResource("/contrato/respuestas/$nombre.json")!!.readText(),
    ).cotizacion

    private val numeracion: Numeracion = JsonNeltume.decodeFromString(
        Numeracion.serializer(),
        javaClass.getResource("/contrato/respuestas/numeracion.json")!!.readText(),
    )

    @Test fun cantidadDelFleteEntreUnoYDiezMil() {
        assertNull(errorCantidadFlete("1"))
        assertNull(errorCantidadFlete("10000"))
        assertEquals("La cantidad debe ser un número entero entre 1 y 10.000.", errorCantidadFlete("0"))
        assertEquals("La cantidad debe ser un número entero entre 1 y 10.000.", errorCantidadFlete("10001"))
        assertEquals("La cantidad debe ser un número entero entre 1 y 10.000.", errorCantidadFlete(""))
    }

    @Test fun unitarioDelFleteAdmiteCeroYHastaCienMillones() {
        assertNull(errorUnitarioFlete(""), "vacío es \$0, como en la web")
        assertNull(errorUnitarioFlete("0"))
        assertNull(errorUnitarioFlete("\$15.000"))
        assertNull(errorUnitarioFlete("100.000.000"))
        assertEquals("El flete debe ser un monto entero en pesos, entre \$0 y \$100.000.000.", errorUnitarioFlete("100.000.001"))
        assertEquals("El flete debe ser un monto entero en pesos, entre \$0 y \$100.000.000.", errorUnitarioFlete("12,5"))
    }

    @Test fun modificarUnaEmitidaPorId() {
        val emitida = cotizacion("detalle-emitida")
        val panel = EstadoPanel()
        assertFalse(panel.puedeModificar(emitida))
        assertFalse(panel.admiteCambios(emitida))
        panel.alternarModificar(emitida)
        assertEquals(emitida.id, panel.modificando)
        assertTrue(panel.admiteCambios(emitida))
        // Otra emitida no hereda el modo edición.
        assertFalse(panel.admiteCambios(emitida.copy(id = "otra")))
        panel.alternarModificar(emitida)
        assertNull(panel.modificando)
    }

    @Test fun borradorAdmiteCambiosYAprobadaNo() {
        val panel = EstadoPanel()
        assertTrue(panel.admiteCambios(cotizacion("detalle-borrador")))
        assertFalse(panel.admiteCambios(cotizacion("detalle-aprobada")))
    }

    @Test fun modificarDesdeLaIndicacionAbreElFlete() {
        val emitida = cotizacion("detalle-emitida").copy(flete = 0, fleteDescripcion = null)
        val panel = EstadoPanel()
        assertFalse(panel.conFlete(emitida))
        panel.modificarConFlete(emitida)
        assertTrue(panel.admiteCambios(emitida))
        assertTrue(panel.conFlete(emitida))
    }

    @Test fun lineaDeFleteConMontoODescripcion() {
        val sin = cotizacion("detalle-borrador").copy(flete = 0, fleteDescripcion = null)
        assertFalse(EstadoPanel().conFlete(sin))
        assertTrue(EstadoPanel().conFlete(sin.copy(fleteDescripcion = "Despacho a Temuco")))
        assertTrue(EstadoPanel().conFlete(sin.copy(flete = 25000)))
        assertFalse(EstadoPanel().conFlete(sin.copy(fleteDescripcion = "")))
    }

    @Test fun menuDeLaCotizacion() {
        val borrador = cotizacion("detalle-borrador")
        assertTrue(ofreceCopiarResumen(borrador))
        assertFalse(ofreceCopiarResumen(borrador.copy(montos = borrador.montos.copy(lineas = emptyList()))))
        assertFalse(ofreceAnular(borrador))
        assertTrue(ofreceAnular(cotizacion("detalle-emitida")))
        assertTrue(ofreceAnular(cotizacion("detalle-aprobada")))
        assertFalse(ofreceAnular(borrador.copy(estado = EstadoCotizacion.ANULADA)))
        assertFalse(ofreceAnular(borrador.copy(estado = EstadoCotizacion.REEMPLAZADA)))
    }

    @Test fun soloSeComparteElPdfVigente() {
        val emitida = cotizacion("detalle-emitida")
        assertTrue(pdfCompartible(emitida, "cotizacion-323.pdf"))
        assertFalse(pdfCompartible(emitida, "nota-577.pdf"))
        assertFalse(pdfCompartible(emitida.copy(estado = EstadoCotizacion.REEMPLAZADA), "cotizacion-323.pdf"))
        assertFalse(pdfCompartible(emitida.copy(estado = EstadoCotizacion.ANULADA), "cotizacion-323.pdf"))
        assertFalse(pdfCompartible(null, "cotizacion-323.pdf"))
    }

    @Test fun cambiarNumeroDeNotaSoloConFabrica() {
        val aprobada = cotizacion("detalle-aprobada")
        val nota = aprobada.notas.first()
        assertTrue(cambiaNumeroNota(aprobada, nota, admin = true))
        assertFalse(cambiaNumeroNota(aprobada, nota.copy(fabrica = null), admin = true))
        assertFalse(cambiaNumeroNota(aprobada, nota, admin = false))
        assertFalse(cambiaNumeroNota(aprobada, nota.copy(anulada = true), admin = true))
        assertTrue(cambiaNumeroCotizacion(aprobada, admin = true))
        assertFalse(cambiaNumeroCotizacion(cotizacion("detalle-borrador"), admin = true))
    }

    @Test fun numeroNuevoConLosMensajesDeLaWeb() {
        val serie = serieDe(numeracion, "cotizacion", null)
        assertEquals(Serie(323, 324, 1323), serie)
        assertEquals(Serie(577, 578, 1577), serieDe(numeracion, "nota", Fabrica.PANGUIPULLI))
        assertEquals("Escribe el número nuevo.", errorNumeroNuevo("", 323, serie))
        assertEquals("El número debe ser un entero positivo.", errorNumeroNuevo("0", 323, serie))
        assertEquals("El número debe ser un entero positivo.", errorNumeroNuevo("12a", 323, serie))
        assertEquals("El documento ya tiene el N° 323.", errorNumeroNuevo("323", 323, serie))
        assertEquals("El número puede saltar hasta 1.000 sobre el último: elige uno hasta el 1.323.", errorNumeroNuevo("1.324", 323, serie))
        assertNull(errorNumeroNuevo("1.250", 323, serie))
        assertNull(errorNumeroNuevo("5000", 323, null), "sin la numeración valida el servidor")
    }

    @Test fun numeroManualAlEmitir() {
        val serie = serieDe(numeracion, "cotizacion", null)
        assertNull(errorNumeroManual("", serie))
        assertEquals("El N° 300 ya se usó o quedó reservado: elige uno desde el 324.", errorNumeroManual("300", serie))
        assertEquals("El número puede saltar hasta 1.000 sobre el último: elige uno entre el 324 y el 1.323.", errorNumeroManual("2000", serie))
        assertNull(errorNumeroManual("324", serie))
        assertNull(errorNumeroManual("2000", null))
    }

    @Test fun descuentoConLosMensajesDeLaWeb() {
        assertNull(errorDescuento("12,5", 50.0))
        assertEquals("El descuento debe estar entre 0 y 50%.", errorDescuento("51", 50.0))
        assertEquals("Usa como máximo dos decimales.", errorDescuento("1,234", 50.0))
    }

    @Test fun pdfPerdidoNombraElDocumento() {
        val aprobada = cotizacion("detalle-aprobada")
        assertEquals(
            "El archivo de la cotización N° 323 ya no está en el servidor. Se puede regenerar con los mismos datos con que se emitió.",
            textoPdfPerdido(aprobada, "cotizacion", null),
        )
        val nota = aprobada.notas.first()
        assertTrue(textoPdfPerdido(aprobada, "nota", nota.fabrica).startsWith("El archivo de la nota de pedido N° ${nota.numero} · Panguipulli ya no está"))
    }

    @Test fun receptorConRutNormalizado() {
        val r = receptorAGuardar(ReceptorFacturacion("  Lingue SpA ", "76543210-3", "Construcción", "Camino 4", "", " a@b.cl "))
        assertEquals("Lingue SpA", r.razonSocial)
        assertEquals("76.543.210-3", r.rut)
        assertNull(r.comuna)
        assertEquals("a@b.cl", r.correo)
    }

    @Test fun datosSinGuardarPorSeccion() {
        val panel = EstadoPanel()
        panel.marcarSinGuardar("cliente", 2)
        panel.marcarSinGuardar("flete", 1)
        assertEquals(3, panel.camposSinGuardar)
        panel.marcarSinGuardar("cliente", 0)
        assertEquals(1, panel.camposSinGuardar)
    }
}
