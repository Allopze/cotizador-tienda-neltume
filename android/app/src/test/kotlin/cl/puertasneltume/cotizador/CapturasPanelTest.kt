package cl.puertasneltume.cotizador

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasScrollAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTextReplacement
import androidx.navigation3.runtime.NavBackStack
import androidx.navigation3.runtime.NavKey
import androidx.test.core.app.ApplicationProvider
import cl.puertasneltume.cotizador.comun.Avisos
import cl.puertasneltume.cotizador.comun.LocalAvisos
import cl.puertasneltume.cotizador.comun.LocalContenedor
import cl.puertasneltume.cotizador.comun.LocalNavegador
import cl.puertasneltume.cotizador.cotizar.AccionesCotizar
import cl.puertasneltume.cotizador.cotizar.CotizadorViewModel
import cl.puertasneltume.cotizador.cotizar.EstadoCotizador
import cl.puertasneltume.cotizador.cotizar.LocalCotizador
import cl.puertasneltume.cotizador.cotizar.PanelChat
import cl.puertasneltume.cotizador.cotizar.PanelCotizacion
import cl.puertasneltume.cotizador.cotizar.panel.ETIQUETA_MODIFICAR_FLETE
import cl.puertasneltume.cotizador.cotizar.panel.EstadoPanel
import cl.puertasneltume.cotizador.datos.CifradorEnClaro
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.diseno.TemaNeltume
import cl.puertasneltume.cotizador.navegacion.Navegador
import cl.puertasneltume.cotizador.navegacion.Seccion
import cl.puertasneltume.cotizador.nucleo.api.JsonNeltume
import cl.puertasneltume.cotizador.nucleo.modelo.Cotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.Separador
import cl.puertasneltume.cotizador.nucleo.modelo.TipoSeparador
import cl.puertasneltume.cotizador.nucleo.modelo.Detalle
import com.github.takahirom.roborazzi.captureRoboImage
import com.github.takahirom.roborazzi.captureScreenRoboImage
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * El panel de una emitida y la línea de flete en un teléfono de 360 dp: «Modificar» y «Registrar aprobación del
 * cliente» a la vista sin bajar por la lista, la indicación del flete con «Modificar» a un toque, «Agregar flete» en
 * la cabecera de Productos y los errores del flete. Las capturas quedan en app/build/capturas/panel-*.png.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w360dp-h740dp-xxhdpi")
class CapturasPanelTest {
    @get:Rule val regla = createComposeRule()

    private val contenedor by lazy {
        Contenedor(ApplicationProvider.getApplicationContext(), servidor = "http://127.0.0.1:9", cifrador = CifradorEnClaro())
    }

    private fun cotizacion(nombre: String): Cotizacion = JsonNeltume.decodeFromString(
        Detalle.serializer(),
        javaClass.getResource("/contrato/respuestas/$nombre.json")!!.readText(),
    ).cotizacion

    private val acciones = AccionesCotizar({}, {}, {}, {}, {}, {}, {}, {})

    @Composable
    private fun Marco(contenido: @Composable (CotizadorViewModel) -> Unit) {
        val alcance = rememberCoroutineScope()
        val vm = remember { CotizadorViewModel(contenedor) }
        val navegador = remember { Navegador(Seccion.entries.associateWith { NavBackStack<NavKey>(it.raiz) }, Seccion.COTIZAR) }
        TemaNeltume(false) {
            CompositionLocalProvider(
                LocalContenedor provides contenedor,
                LocalNavegador provides navegador,
                LocalAvisos provides remember { Avisos(alcance) },
                LocalCotizador provides vm,
            ) { Box(Modifier.fillMaxSize().background(Neltume.colores.papel)) { contenido(vm) } }
        }
    }

    private fun panel(q: Cotizacion, estado: EstadoPanel = EstadoPanel()) = regla.setContent {
        Marco { vm -> PanelCotizacion(vm, EstadoCotizador(cargando = false, cotizacion = q), admin = true, acciones = acciones, panel = estado) }
    }

    private fun bajarA(texto: String) = regla.onNode(hasScrollAction()).performScrollToNode(hasText(texto))

    private fun capturar(nombre: String) = regla.onRoot().captureRoboImage("build/capturas/$nombre.png")


    @Test fun emitidaMuestraModificarYAprobarSinBajar() {
        panel(cotizacion("detalle-emitida"))
        // La barra del total es fija: sus dos acciones se ven sin desplazar la lista.
        regla.onNodeWithText("Registrar aprobación del cliente").assertIsDisplayed()
        regla.onAllNodesWithText("Modificar").fetchSemanticsNodes().let { assert(it.size >= 2) { "aviso y barra" } }
        regla.onNodeWithText("Para cambiarla se crea una revisión: una versión nueva en borrador que reemplazará a esta al emitirla. Este PDF se conserva.").assertIsDisplayed()
        regla.onNodeWithText("Emitir revisión").assertDoesNotExist()
        capturar("panel-emitida-360")
    }

    @Test fun emitidaModificandoConservaLaAprobacion() {
        val q = cotizacion("detalle-emitida")
        panel(q, EstadoPanel(modificando = q.id))
        regla.onNodeWithText("Registrar aprobación del cliente").assertIsDisplayed()
        regla.onAllNodesWithText("Terminar").fetchSemanticsNodes().let { assert(it.size >= 2) }
        regla.onNodeWithText("Modo edición: el primer cambio crea una revisión (una versión nueva en borrador que reemplazará a esta al emitirla) y este PDF se conserva.").assertIsDisplayed()
        capturar("panel-emitida-modificando-360")
    }

    @Test fun emitidaSinFleteIndicaModificarYAbreLaLinea() {
        panel(cotizacion("detalle-emitida").copy(flete = 0, fleteDescripcion = null))
        bajarA("Para agregar flete, toca Modificar")
        capturar("panel-emitida-indicacion-flete-360")
        regla.onNodeWithText("Para agregar flete, toca Modificar").assertIsDisplayed()
        regla.onNodeWithTag(ETIQUETA_MODIFICAR_FLETE).performClick()
        bajarA("Guardar flete")
        regla.onNodeWithText("Guardar flete").assertIsDisplayed()
        regla.onNodeWithText("Para agregar flete, toca Modificar").assertDoesNotExist()
        capturar("panel-emitida-flete-abierto-360")
    }

    @Test fun borradorAgregaFleteDesdeLaCabeceraYValida() {
        panel(cotizacion("detalle-borrador").copy(flete = 0, fleteDescripcion = null))
        bajarA("Agregar flete")
        regla.onNodeWithText("Agregar flete").performClick()
        bajarA("Guardar flete")
        regla.onNode(hasSetTextAction() and hasText("Cantidad")).performTextReplacement("0")
        regla.onNode(hasSetTextAction() and hasText("Unitario sin IVA")).performTextReplacement("200.000.000")
        regla.onNodeWithText("Guardar flete").performClick()
        bajarA("Guardar flete")
        regla.onNodeWithText("La cantidad debe ser un número entero entre 1 y 10.000.").assertExists()
        regla.onNodeWithText("El flete debe ser un monto entero en pesos, entre \$0 y \$100.000.000.").assertExists()
        capturar("panel-borrador-flete-errores-360")
    }

    @Test fun borradorConFleteNoRepiteAgregar() {
        panel(cotizacion("detalle-borrador"))
        bajarA("Guardar flete")
        regla.onNodeWithText("Agregar flete").assertDoesNotExist()
        regla.onNodeWithContentDescription("Quitar flete").assertExists()
    }

    @Test fun borradorMuestraSeparadoresYAgregaOtro() {
        val q = cotizacion("detalle-borrador")
        panel(
            q.copy(
                separadores = listOf(
                    Separador("t", TipoSeparador.TITULO, 0, "Puertas interiores"),
                    Separador("e", TipoSeparador.ESPACIO, q.solicitudes.size),
                    Separador("l", TipoSeparador.LINEA, q.solicitudes.size),
                ),
            ),
        )
        bajarA("Puertas interiores")
        regla.onNodeWithText("Puertas interiores").assertIsDisplayed()
        regla.onNodeWithContentDescription("Acciones del título «Puertas interiores»").assertExists()
        capturar("panel-borrador-separadores-360")
        bajarA("Espacio en blanco")
        regla.onNodeWithContentDescription("Acciones de la línea").assertExists()
        capturar("panel-borrador-separadores-final-360")
        // «Separador» en la cabecera abre el diálogo: título por omisión, al final.
        bajarA("Producto")
        regla.onNodeWithText("Separador").performClick()
        regla.onNodeWithText("Agregar separador").assertIsDisplayed()
        regla.onNodeWithText("Texto del título").assertExists()
        captureScreenRoboImage("build/capturas/panel-dialogo-separador-360.png")
    }

    @Test fun aprobadaOfreceVerSeguimiento() {
        panel(cotizacion("detalle-aprobada"))
        regla.onNodeWithText("Ver seguimiento del pedido").assertIsDisplayed()
        capturar("panel-aprobada-barra-360")
    }

    @Test fun datosSinGuardarSeCuentanEnElPanel() {
        val estado = EstadoPanel()
        panel(cotizacion("detalle-borrador"), estado)
        bajarA("Guardar flete")
        regla.onNode(hasSetTextAction() and hasText("Cantidad")).performTextReplacement("3")
        regla.waitForIdle()
        assert(estado.camposSinGuardar == 1) { "flete: ${estado.camposSinGuardar}" }
    }

    /** Un borrador con un ítem de modelo desconocido: la pregunta ofrece «Crear en el catálogo» (preguntas-pendientes.tsx). */
    @Test fun preguntaPendienteOfreceCrearEnElCatalogo() {
        val q = JsonNeltume.decodeFromString(
            Cotizacion.serializer(),
            """{"id":"x","estado":"borrador","actualizada":"","historial":[{"rol":"usuario","texto":"1 XYZ pino oregon"},{"rol":"asistente","texto":"No encontré el modelo XYZ."}],
               "solicitudes":[{"modelo":"XYZ","madera":"PINO OREGON","cantidad":1}],
               "incompletos":[{"indice":0,"pregunta":"No encontré el modelo “XYZ”.","rechazo":{"tipo":"modelo_desconocido","valor":"XYZ","disponibles":["HUILO HUILO","RANCO"]}}]}""",
        )
        regla.setContent { Marco { vm -> PanelChat(vm, EstadoCotizador(cargando = false, cotizacion = q), acciones) } }
        regla.onNode(hasScrollAction()).performScrollToNode(hasText("Crear en el catálogo"))
        regla.onNodeWithText("Crear en el catálogo").assertIsDisplayed()
        capturar("chat-pregunta-alta-360")
    }
}
