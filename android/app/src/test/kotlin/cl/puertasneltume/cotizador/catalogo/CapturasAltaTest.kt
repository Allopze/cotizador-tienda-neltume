package cl.puertasneltume.cotizador.catalogo

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.test.core.app.ApplicationProvider
import cl.puertasneltume.cotizador.Contenedor
import cl.puertasneltume.cotizador.ajustes.BarraGuardar
import cl.puertasneltume.cotizador.ajustes.SeccionAvanzada
import cl.puertasneltume.cotizador.comun.LocalContenedor
import cl.puertasneltume.cotizador.datos.CifradorEnClaro
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.diseno.TemaNeltume
import cl.puertasneltume.cotizador.nucleo.reglas.PrefillAlta
import cl.puertasneltume.cotizador.nucleo.reglas.PreguntaPendiente
import com.github.takahirom.roborazzi.captureRoboImage
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import kotlin.test.assertEquals
import kotlin.test.assertNull

/** Alta con prellenado, vacíos del catálogo y barra de guardar de Ajustes, contra alta-producto.tsx y borrador.tsx. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w360dp-h1400dp-xxhdpi")
class CapturasAltaTest {
    private val contenedor by lazy {
        Contenedor(ApplicationProvider.getApplicationContext(), servidor = "http://127.0.0.1:9", cifrador = CifradorEnClaro())
    }
    private val prefill = PrefillAlta("PUERTA", "Roble", "Raulí", null, 0.8, 0.8, null)

    @Composable
    private fun Marco(contenido: @Composable () -> Unit) = TemaNeltume(false) {
        CompositionLocalProvider(LocalContenedor provides contenedor) {
            Box(Modifier.fillMaxSize().background(Neltume.colores.papel)) { contenido() }
        }
    }

    @Test fun prellenado() {
        val campos = camposDe(prefill)
        assertEquals("Roble", campos.getValue(CampoAlta.MODELO))
        assertEquals("0,8", campos.getValue(CampoAlta.ANCHO_MIN))
        assertEquals(CampoAlta.LARGO, primeroPorCompletar(campos))
        assertEquals(CampoAlta.FAMILIA, primeroPorCompletar(camposDe(prefill.copy(familia = null))))
        assertEquals(CampoAlta.MEDIDA, primeroPorCompletar(camposDe(prefill.copy(familia = "MARCO"))))
    }

    @Test fun botonDeLaPregunta() {
        val p = PreguntaPendiente("k", listOf(0), null, null, "¿Qué modelo?", null, emptyList(), null, prefill)
        assertEquals("Crear en el catálogo", textoBotonAlta(p))
        assertEquals("Es otro modelo: crearlo en el catálogo", textoBotonAlta(p.copy(modeloNuevo = true)))
        assertNull(textoBotonAlta(p.copy(alta = null)))
    }

    /** Placeholders de la web, sin prefijo «$», con el prellenado de un ítem pendiente. */
    @Test fun formularioPrellenado() = captureRoboImage("build/capturas/alta-prellenada-360.png") {
        Marco {
            val vm = remember { AltaViewModel(contenedor, prefill) }
            FormularioAlta(vm, 16.dp)
        }
    }

    @Test fun formularioVacio() = captureRoboImage("build/capturas/alta-vacia-360.png") {
        Marco {
            val vm = remember { AltaViewModel(contenedor) }
            FormularioAlta(vm, 16.dp)
        }
    }

    /** Vacíos sin título y la barra de guardar visible y deshabilitada sin cambios; «Avanzado · …» en una línea. */
    @Test fun vaciosYBarra() = captureRoboImage("build/capturas/catalogo-vacios-barra-360.png") {
        Marco {
            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                VacioGestion(false) {}
                VacioGestion(true) {}
                VacioModelos("Rancho")
                SeccionAvanzada("modelo y clave del asistente", "Advertencia", false, {}) {}
                BarraGuardar(sucio = false, ocupado = false, error = null, alDescartar = {}, alGuardar = {})
            }
        }
    }
}
