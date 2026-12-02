package cl.puertasneltume.cotizador.cotizar.operacion

import cl.puertasneltume.cotizador.nucleo.api.JsonNeltume
import cl.puertasneltume.cotizador.nucleo.modelo.Cliente
import cl.puertasneltume.cotizador.nucleo.modelo.ClienteDirectorio
import cl.puertasneltume.cotizador.nucleo.modelo.ClienteRegistrado
import cl.puertasneltume.cotizador.nucleo.modelo.Cotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.Detalle
import cl.puertasneltume.cotizador.nucleo.modelo.EstadoOperativo
import cl.puertasneltume.cotizador.nucleo.modelo.Fabrica
import cl.puertasneltume.cotizador.nucleo.modelo.Facturacion
import cl.puertasneltume.cotizador.nucleo.modelo.ReceptorFacturacion
import cl.puertasneltume.cotizador.nucleo.modelo.TipoDocumento
import cl.puertasneltume.cotizador.nucleo.reglas.Fechas
import cl.puertasneltume.cotizador.nucleo.reglas.Limites
import cl.puertasneltume.cotizador.nucleo.reglas.combinarReceptorConRegistro
import cl.puertasneltume.cotizador.nucleo.reglas.receptorAGuardar
import cl.puertasneltume.cotizador.nucleo.reglas.receptorDesdeSugerencia
import cl.puertasneltume.cotizador.nucleo.reglas.validarReceptor
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** Reglas de presentación del seguimiento que repiten la web (seguimiento-operacion.tsx, facturacion-operacion.tsx…). */
class OperacionTest {
    private val aprobada: Cotizacion = JsonNeltume.decodeFromString(
        Detalle.serializer(),
        javaClass.getResource("/contrato/respuestas/detalle-aprobada.json")!!.readText(),
    ).cotizacion

    private val completo = ReceptorFacturacion("Constructora Lingue SpA", "76.543.210-3", "Construcción", "Camino Villarrica Km 4", "Pucón", null)

    @Test fun detallesBajoCadaPaso() {
        val d = detallesPasos(aprobada)
        // La fecha es la del contrato regenerado (`npm run movil:contrato`); su formato lo cubren los vectores.
        assertEquals(Fechas.corta(aprobada.fechaEmision!!), d["Emitida"])
        assertEquals(Fechas.corta(aprobada.fechaAprobacion!!), d["Aprobada"])
        assertTrue(Regex("""\d{1,2} [a-z]{3} \d{4}""").matches(d["Emitida"]!!))
        assertEquals("50 %", d["Anticipo"])
        assertEquals("N° 577", d["Notas"])
        assertEquals("En producción", d["Producción"])
        assertEquals("Starken", d["Despacho"])
        assertNull(d["Facturada"])
        assertEquals("Paso 6 de 8: Producción, En producción", resumenPasos(5, d))
        assertEquals("Pedido completo", resumenPasos(8, d))
    }

    @Test fun detalleDeVariasFabricasYFacturada() {
        val segunda = aprobada.notas[0].copy(numero = 59, fabrica = Fabrica.SANTIAGO, pdf = "otra.pdf")
        val q = aprobada.copy(notas = aprobada.notas + segunda, facturacion = Facturacion(estado = "facturada"))
        val d = detallesPasos(q)
        assertEquals("N° 577 y N° 59", d["Notas"])
        assertEquals("0 de 2 fábricas", d["Producción"])
        assertEquals("Registrada", d["Facturada"])
        assertNull(detallesPasos(aprobada.copy(despacho = aprobada.despacho?.copy(transporte = "Otro")))["Despacho"])
    }

    @Test fun guardarSeHabilitaAlPasarABoletaConReceptorGuardado() {
        val e = estadoFacturacion(TipoDocumento.FACTURA, completo, TipoDocumento.BOLETA, completo, TipoDocumento.BOLETA)
        assertTrue(e.cambios)
        assertFalse(e.faltaReceptor)
        val sinSaber = estadoFacturacion(null, completo, null, completo, TipoDocumento.FACTURA)
        assertTrue(sinSaber.cambios, "«Aún no sabe» con un receptor guardado lo borra al guardar")
    }

    @Test fun elBorradorSeComparaLimpio() {
        val escrito = completo.copy(razonSocial = "  Constructora Lingue SpA ", rut = "765432103", correo = "")
        val e = estadoFacturacion(TipoDocumento.FACTURA, completo, TipoDocumento.FACTURA, escrito, TipoDocumento.FACTURA)
        assertFalse(e.cambios)
        assertFalse(e.faltaReceptor)
        assertTrue(e.copiable)
    }

    @Test fun marcarFacturaExigeElReceptorGuardado() {
        val sinGuardar = estadoFacturacion(null, null, TipoDocumento.FACTURA, completo, TipoDocumento.FACTURA)
        assertTrue(sinGuardar.cambios)
        assertTrue(sinGuardar.faltaReceptor, "con cambios sin guardar no se marca como Factura")
        assertTrue(sinGuardar.avisoFaltantes)
        assertEquals(emptyList(), sinGuardar.faltantes)
        val boleta = estadoFacturacion(TipoDocumento.BOLETA, null, TipoDocumento.BOLETA, ReceptorFacturacion(), TipoDocumento.FACTURA)
        assertTrue(boleta.avisoFaltantes)
        assertEquals(listOf("razón social", "RUT válido", "giro", "dirección"), boleta.faltantes)
    }

    @Test fun erroresDelReceptorComoLaWeb() {
        val errores = validarReceptor(ReceptorFacturacion(rut = "12.345.678-0", correo = "facturas@"))
        assertEquals("Revisa el RUT (ej. 76.543.210-3).", errores["rut"])
        assertEquals("Revisa el correo (ej. facturas@empresa.cl).", errores["correo"])
        assertTrue(validarReceptor(completo).isEmpty())
        assertEquals("76.543.210-3", receptorAGuardar(completo.copy(rut = "76543210-3")).rut)
    }

    @Test fun precargaDesdeElRegistro() {
        val registro = ClienteRegistrado(id = "1", nombre = "Lingue", rut = "76.543.210-3", giro = "Construcción", direccion = "Km 4", correo = "f@lingue.cl")
        val desdeCotizacion = combinarReceptorConRegistro(Cliente(nombre = "Constructora Lingue", comuna = "Pucón"), registro)
        assertEquals(ReceptorFacturacion("Constructora Lingue", "76.543.210-3", "Construcción", "Km 4", "Pucón", "f@lingue.cl"), desdeCotizacion)
        val conPropio = combinarReceptorConRegistro(Cliente(nombre = "X"), registro.copy(receptorFacturacion = completo))
        assertEquals(completo.copy(correo = "f@lingue.cl"), conPropio)
        val sugerido = receptorDesdeSugerencia(ClienteDirectorio(nombre = "Lingue", rut = "76.543.210-3", correo = "f@lingue.cl", registrado = true))
        assertEquals("Lingue", sugerido.razonSocial)
        assertEquals("f@lingue.cl", sugerido.correo)
    }

    @Test fun resumenDelRepartoEnVivo() {
        assertEquals("Ningún ítem tiene fábrica todavía.", resumenReparto(listOf(null, null), true))
        assertEquals("Se generará 1 nota: Panguipulli, 2 ítems", resumenReparto(listOf(Fabrica.PANGUIPULLI, Fabrica.PANGUIPULLI), true))
        assertEquals(
            "Se generarán 2 notas: Panguipulli, 1 ítem · Santiago, 1 ítem · sin fábrica: 1 ítem",
            resumenReparto(listOf(Fabrica.PANGUIPULLI, Fabrica.SANTIAGO, null), true),
        )
        assertEquals("Santiago, 1 ítem", resumenReparto(listOf(Fabrica.SANTIAGO), false))
    }

    @Test fun anularElAnticipoAvisaQueFrenaLaProduccion() {
        val pago = aprobada.pagos.single()
        assertEquals(
            "La nota de pedido ya está generada y quedarían $0 pagados, menos del 50 % ($576.307): la producción no podrá terminarse hasta volver a registrar el anticipo.",
            avisoAnularPago(aprobada.copy(estadoOperativo = EstadoOperativo.EN_PRODUCCION), pago),
        )
        assertNull(avisoAnularPago(aprobada.copy(estadoOperativo = EstadoOperativo.PAGADA), pago))
        assertEquals(300, Limites.LARGO_MOTIVO)
    }
}
