package cl.puertasneltume.cotizador.historial

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.diseno.TemaNeltume
import cl.puertasneltume.cotizador.nucleo.api.JsonNeltume
import cl.puertasneltume.cotizador.nucleo.modelo.Detalle
import cl.puertasneltume.cotizador.nucleo.modelo.EstadoCotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.Listado
import cl.puertasneltume.cotizador.nucleo.modelo.Papelera
import com.github.takahirom.roborazzi.captureRoboImage
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Capturas del historial y la papelera con las respuestas reales del contrato, en un teléfono de 360 dp. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w360dp-h740dp-xxhdpi")
class CapturasHistorialTest {
    private fun texto(nombre: String) = javaClass.getResource("/contrato/respuestas/$nombre.json")!!.readText()
    private val fila by lazy { JsonNeltume.decodeFromString(Listado.serializer(), texto("listado")).cotizaciones.first() }
    private val papelera by lazy { JsonNeltume.decodeFromString(Papelera.serializer(), texto("papelera")) }

    @Composable
    private fun Marco(oscuro: Boolean = false, contenido: @Composable () -> Unit) = TemaNeltume(oscuro) {
        Box(Modifier.fillMaxSize().background(Neltume.colores.papel)) { contenido() }
    }

    /** Aprobada con nota, boleta y pago; revisión en borrador; reemplazada; emitida vencida. */
    @Test fun filas360() = captureRoboImage("build/capturas/historial-filas-360.png") {
        Marco {
            Column(Modifier.verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                FilaHistorial(fila, {}, {}, {}, {})
                FilaHistorial(fila.copy(id = "b", numero = null, estado = EstadoCotizacion.BORRADOR, origen = 321, notas = emptyList(), pagado = 0, pendientes = 1), {}, {}, {}, null)
                FilaHistorial(fila.copy(id = "r", numero = 320, estado = EstadoCotizacion.REEMPLAZADA, reemplazadaPor = 324, notas = emptyList()), {}, {}, {}, null)
                FilaHistorial(fila.copy(id = "e", numero = 1234, estado = EstadoCotizacion.EMITIDA, vencida = true, notas = emptyList(), pagado = 0, total = 12_345_678), {}, {}, {}, null)
            }
        }
    }

    @Test fun actividad() = captureRoboImage("build/capturas/historial-actividad-360.png") {
        val eventos = JsonNeltume.decodeFromString(Detalle.serializer(), texto("detalle-aprobada")).eventos
        Marco {
            Column(Modifier.verticalScroll(rememberScrollState()).padding(16.dp)) {
                ListaActividad(emptyList(), null)
                ListaActividad(eventos.take(3), null)
            }
        }
    }

    @Test fun papeleraRestaurada() = captureRoboImage("build/capturas/papelera-restaurada-360.png") {
        Marco {
            ContenidoPapelera(
                "", {}, false, papelera.copy(total = 31), null, null,
                Restaurado("x", "Juan Pérez", listOf("El número quedó libre: se asigna al emitir.")),
                false, {}, {}, {}, {},
            )
        }
    }

    @Test fun papeleraSinCoincidenciasOscura() = captureRoboImage("build/capturas/papelera-sin-coincidencias-oscuro.png") {
        Marco(oscuro = true) {
            ContenidoPapelera("Nuñez", {}, true, papelera.copy(borradores = emptyList(), total = 0), "No se pudo conectar.", null, null, false, {}, {}, {}, {})
        }
    }
}
