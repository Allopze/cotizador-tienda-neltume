package cl.puertasneltume.cotizador.sesion

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.navigation3.runtime.NavBackStack
import androidx.navigation3.runtime.NavKey
import androidx.test.core.app.ApplicationProvider
import cl.puertasneltume.cotizador.Contenedor
import cl.puertasneltume.cotizador.ayuda.PantallaAyuda
import cl.puertasneltume.cotizador.catalogo.SECCIONES_CATALOGO
import cl.puertasneltume.cotizador.catalogo.seccionesVisibles
import cl.puertasneltume.cotizador.comun.LocalContenedor
import cl.puertasneltume.cotizador.comun.LocalNavegador
import cl.puertasneltume.cotizador.datos.CifradorEnClaro
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.diseno.TemaNeltume
import cl.puertasneltume.cotizador.navegacion.Navegador
import cl.puertasneltume.cotizador.navegacion.Seccion
import com.github.takahirom.roborazzi.captureRoboImage
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import kotlin.test.assertEquals

/** Ingreso, primera cuenta y ayuda en un teléfono de 360 dp, y el orden de las secciones del catálogo. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w360dp-h740dp-xxhdpi")
class CapturasIngresoTest {
    private val contenedor by lazy {
        Contenedor(ApplicationProvider.getApplicationContext(), servidor = "http://127.0.0.1:9", cifrador = CifradorEnClaro())
    }

    @Before fun sinGestor() {
        GestorDeClaves.activo = false
    }

    @Composable
    private fun Marco(contenido: @Composable () -> Unit) = TemaNeltume(false) {
        val navegador = remember { Navegador(Seccion.entries.associateWith { NavBackStack<NavKey>(it.raiz) }, Seccion.AJUSTES) }
        CompositionLocalProvider(LocalContenedor provides contenedor, LocalNavegador provides navegador) {
            Box(Modifier.fillMaxSize().background(Neltume.colores.papel)) { contenido() }
        }
    }

    @Test fun seccionesDelCatalogoEnElOrdenDeLaWeb() {
        assertEquals(listOf("consultar", "importar", "agregar", "modelos", "manuales", "configuracion"), SECCIONES_CATALOGO.map { it.id })
        assertEquals(listOf("consultar", "agregar"), seccionesVisibles(false).map { it.id })
    }

    @Test fun ingreso() = captureRoboImage("build/capturas/ingreso-360.png") {
        Marco { PantallaIngreso(contenedor.sesion, contenedor.api, "", primeraCuenta = false, sinConexion = null) }
    }

    @Config(qualifiers = "w360dp-h1600dp-xxhdpi")
    @Test fun primeraCuenta() = captureRoboImage("build/capturas/primera-cuenta-360.png") {
        Marco { PantallaIngreso(contenedor.sesion, contenedor.api, "", primeraCuenta = true, sinConexion = null) }
    }

    @Test fun ayuda() = captureRoboImage("build/capturas/ayuda-360.png") {
        Marco { PantallaAyuda() }
    }
}
