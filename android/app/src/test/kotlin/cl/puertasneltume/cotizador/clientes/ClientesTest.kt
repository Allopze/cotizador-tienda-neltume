package cl.puertasneltume.cotizador.clientes

import cl.puertasneltume.cotizador.nucleo.reglas.receptorAGuardar
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.diseno.TemaNeltume
import cl.puertasneltume.cotizador.nucleo.api.DirectorioClientes
import cl.puertasneltume.cotizador.nucleo.api.JsonNeltume
import cl.puertasneltume.cotizador.nucleo.modelo.ClienteDirectorio
import cl.puertasneltume.cotizador.nucleo.modelo.ReceptorFacturacion
import cl.puertasneltume.cotizador.nucleo.modelo.TipoDocumento
import com.github.takahirom.roborazzi.captureRoboImage
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import kotlin.test.assertEquals

/** Textos y reglas del directorio de clientes contra pantalla-clientes.tsx, cliente-fila.tsx y dialogo-cliente.tsx. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w360dp-h740dp-xxhdpi")
class ClientesTest {
    private val solo: ClienteDirectorio by lazy {
        JsonNeltume.decodeFromString(
            DirectorioClientes.serializer(),
            javaClass.getResource("/contrato/respuestas/clientes-directorio.json")!!.readText(),
        ).clientes.first()
    }
    private val frecuente by lazy {
        solo.copy(
            id = "c1", registrado = true, rut = "76.543.210-3", giro = "Construcción", correo = "facturas@lingue.cl",
            notas = "Paga a 30 días", documentoHabitual = TipoDocumento.FACTURA, actualizado = "2026-11-17T20:09:53.741Z",
            receptorFacturacion = ReceptorFacturacion("Constructora Lingue", "76.543.210-3"), cantidad = 12,
        )
    }

    @Test fun titulos() {
        assertEquals("Nuevo cliente frecuente", tituloHoja(ModoCliente.Nuevo()))
        assertEquals("Guardar como cliente frecuente", tituloHoja(ModoCliente.Nuevo(solo)))
        assertEquals("Editar cliente: Juan Pérez", tituloHoja(ModoCliente.Editar(frecuente.comoRegistrado())))
    }

    @Test fun receptorComoLaWeb() {
        assertEquals(
            mapOf("rut" to "Revisa el RUT (ej. 76.543.210-3).", "correo" to "Revisa el correo (ej. facturas@empresa.cl)."),
            erroresReceptor(ReceptorFacturacion(rut = "1-1", correo = "no")),
        )
        assertEquals(emptyMap(), erroresReceptor(ReceptorFacturacion(rut = " ", correo = "")))
        assertEquals(
            ReceptorFacturacion("Lingue", "76.543.210-3", null, null, null, "a@b.cl"),
            receptorAGuardar(ReceptorFacturacion(" Lingue ", "765432103", " ", null, "", " a@b.cl ")),
        )
    }

    @Test fun fichaRegistradaDesdeElDirectorio() {
        val r = frecuente.comoRegistrado()
        assertEquals("c1", r.id)
        assertEquals(frecuente.actualizado, r.actualizado)
        assertEquals(TipoDocumento.FACTURA, r.documentoHabitual)
    }

    /** Frecuente con documento habitual y más cotizaciones de las que se muestran; el de solo cotizaciones, sin documento. */
    @Test fun filas360() = captureRoboImage("build/capturas/clientes-filas-360.png") {
        TemaNeltume(false) {
            Box(Modifier.fillMaxSize().background(Neltume.colores.papel)) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    FilaCliente(frecuente, true, {}, admin = true, ocupado = false, {}, {}, {}, {})
                    FilaCliente(solo.copy(documentoHabitual = TipoDocumento.BOLETA, cotizaciones = emptyList(), cantidad = 0), true, {}, admin = true, ocupado = false, {}, {}, {}, {})
                }
            }
        }
    }
}
