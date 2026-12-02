package cl.puertasneltume.cotizador

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.unit.dp
import androidx.navigation3.runtime.NavBackStack
import androidx.navigation3.runtime.NavKey
import androidx.test.core.app.ApplicationProvider
import cl.puertasneltume.cotizador.comun.Avisos
import cl.puertasneltume.cotizador.comun.LocalAvisos
import cl.puertasneltume.cotizador.comun.LocalContenedor
import cl.puertasneltume.cotizador.comun.LocalNavegador
import cl.puertasneltume.cotizador.cotizar.AgregarProducto
import cl.puertasneltume.cotizador.cotizar.CotizadorViewModel
import cl.puertasneltume.cotizador.cotizar.HojaDetalleItem
import cl.puertasneltume.cotizador.cotizar.ListaReferencias
import cl.puertasneltume.cotizador.cotizar.LocalCotizador
import cl.puertasneltume.cotizador.cotizar.item.preguntasDelItem
import cl.puertasneltume.cotizador.cotizar.panel.EstadoPanel
import cl.puertasneltume.cotizador.cotizar.panel.LocalEstadoPanel
import cl.puertasneltume.cotizador.catalogo.textoBotonAlta
import cl.puertasneltume.cotizador.cotizar.TarjetaItem
import cl.puertasneltume.cotizador.cotizar.vistaItems
import cl.puertasneltume.cotizador.datos.CifradorEnClaro
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.diseno.TemaNeltume
import cl.puertasneltume.cotizador.navegacion.Navegador
import cl.puertasneltume.cotizador.navegacion.Seccion
import cl.puertasneltume.cotizador.nucleo.api.JsonNeltume
import cl.puertasneltume.cotizador.nucleo.modelo.Cotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.Detalle
import cl.puertasneltume.cotizador.nucleo.modelo.EstadoCotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.Incompleto
import cl.puertasneltume.cotizador.nucleo.modelo.Personalizado
import cl.puertasneltume.cotizador.nucleo.modelo.Rechazo
import cl.puertasneltume.cotizador.nucleo.modelo.ReferenciaItem
import cl.puertasneltume.cotizador.nucleo.reglas.descripcionItem
import cl.puertasneltume.cotizador.nucleo.reglas.itemCorregible
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.captureRoboImage
import com.github.takahirom.roborazzi.captureScreenRoboImage
import org.junit.Rule
import kotlin.test.assertEquals
import kotlin.test.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Ítems de la cotización en un teléfono de 360 dp: «Editar detalles» a la vista en la tarjeta, el detalle con
 * «Descripción para el documento», «Modelo», «Madera» y «Convertir en producto especial», «Corregir pedido» y la
 * confirmación de «Quitar». Las capturas quedan en app/build/capturas.
 */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w360dp-h740dp-xxhdpi")
class CapturasItemsTest {
    @get:Rule val compose = createComposeRule()

    private val contenedor by lazy {
        Contenedor(ApplicationProvider.getApplicationContext(), servidor = "http://127.0.0.1:9", cifrador = CifradorEnClaro())
    }

    private fun cotizacion(nombre: String): Cotizacion = JsonNeltume.decodeFromString(
        Detalle.serializer(),
        javaClass.getResource("/contrato/respuestas/$nombre.json")!!.readText(),
    ).cotizacion

    /** Aprobada con la nota de pedido aún sin producir: sus ítems se corrigen («Corregir pedido»). */
    private fun aprobadaCorregible() = cotizacion("detalle-aprobada").let { q -> q.copy(notas = q.notas.map { it.copy(inicioProduccion = null) }) }

    @Composable
    private fun Marco(contenido: @Composable () -> Unit) {
        val alcance = rememberCoroutineScope()
        val vm = remember { CotizadorViewModel(contenedor) }
        val navegador = remember { Navegador(Seccion.entries.associateWith { NavBackStack<NavKey>(it.raiz) }, Seccion.COTIZAR) }
        TemaNeltume(false) {
            CompositionLocalProvider(
                LocalContenedor provides contenedor,
                LocalNavegador provides navegador,
                LocalAvisos provides remember { Avisos(alcance) },
                LocalCotizador provides vm,
            ) { Box(Modifier.fillMaxSize().background(Neltume.colores.papel)) { contenido() } }
        }
    }

    /** Las tarjetas de los ítems, como en el panel, y el detalle que abre cada una. */
    @Composable
    private fun Items(q: Cotizacion, editable: Boolean) {
        val vm = LocalCotizador.current
        var detalle by remember { mutableStateOf<Int?>(null) }
        Column(Modifier.verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            vistaItems(q).forEach { v ->
                TarjetaItem(q, v, editable, itemCorregible(q, v.indice), false, null, false, vm, { detalle = v.indice }, {}, Modifier)
            }
        }
        detalle?.let { i -> HojaDetalleItem(q, vistaItems(q)[i], editable, itemCorregible(q, i), false, vm) { detalle = null } }
    }

    private fun mostrar(q: Cotizacion, editable: Boolean) = compose.setContent { Marco { Items(q, editable) } }

    @Test fun laTarjetaMuestraEditarDetalles() {
        mostrar(cotizacion("detalle-borrador"), editable = true)
        compose.onAllNodesWithText("Editar detalles")[0].assertIsDisplayed().assertIsEnabled()
        compose.onRoot().captureRoboImage("build/capturas/items-tarjetas-360.png")
    }

    @Test fun editarDetallesAbreElNombreYLaDescripcion() {
        val q = cotizacion("detalle-borrador")
        mostrar(q, editable = true)
        compose.onAllNodesWithText("Editar detalles")[0].performClick()
        compose.waitForIdle()
        compose.onNode(hasSetTextAction() and hasText("Descripción para el documento")).assertIsEnabled()
        // Abre con el nombre que se ve, para retocarlo.
        compose.onNode(hasSetTextAction() and hasText(descripcionItem(q, 0))).assertExists()
        compose.onNode(hasSetTextAction() and hasText("Modelo")).assertIsEnabled()
        compose.onNode(hasSetTextAction() and hasText("Madera")).assertIsEnabled()
        compose.onNodeWithText("Convertir en producto especial").assertExists()
        captureScreenRoboImage("build/capturas/items-detalle-360.png")
        compose.onNodeWithText("Convertir en producto especial").performScrollTo()
        captureScreenRoboImage("build/capturas/items-detalle-convertir-360.png")
    }

    @Test fun corregirPedidoEditaLaDescripcionPeroNoElModelo() {
        mostrar(aprobadaCorregible(), editable = false)
        compose.onAllNodesWithText("Editar detalles")[0].performClick()
        compose.waitForIdle()
        compose.onNode(hasSetTextAction() and hasText("Descripción para el documento")).assertIsEnabled()
        compose.onNodeWithText("Modelo").assertIsNotEnabled()
        compose.onNodeWithText("Convertir en producto especial").assertDoesNotExist()
        captureScreenRoboImage("build/capturas/items-corregir-pedido-360.png")
    }

    @Test fun quitarPideConfirmacion() {
        val q = cotizacion("detalle-emitida").copy(estado = EstadoCotizacion.EMITIDA)
        mostrar(q, editable = true)
        compose.onNodeWithContentDescription("Acciones del ítem 1").performClick()
        compose.onNode(hasText("Quitar") and hasClickAction()).performClick()
        compose.waitForIdle()
        compose.onNodeWithText("¿Quitar «${descripcionItem(q, 0)}» de la cotización?", substring = true).assertExists()
        compose.onNodeWithText("Se creará un nuevo borrador; el PDF emitido se conserva.", substring = true).assertExists()
        compose.onNode(hasText("Quitar ítem") and hasClickAction()).assertExists()
        captureScreenRoboImage("build/capturas/items-quitar-360.png")
    }

    /** Dos puertas sin hoja ni vano (la segunda es copia de la primera) y el ítem libre. */
    private fun puertasSinTipo(): Cotizacion {
        val q = cotizacion("detalle-borrador")
        val s0 = q.solicitudes[0].copy(tipoMedida = null)
        val l0 = q.montos.lineas.first { it.indice == 0 }.copy(tipoMedida = null)
        return q.copy(
            solicitudes = listOf(s0, q.solicitudes[1], s0.copy(id = "copia")),
            montos = q.montos.copy(lineas = listOf(l0, q.montos.lineas.first { it.indice == 1 }, l0.copy(indice = 2))),
        )
    }

    @Test fun faltaConfirmarLaMedida() {
        mostrar(puertasSinTipo(), editable = true)
        compose.onAllNodesWithText("Falta confirmar la medida").assertCountEquals(2)
        compose.onAllNodesWithText("¿La medida solicitada corresponde a la hoja o al vano?")[0].assertIsDisplayed()
        compose.onAllNodesWithText("Hoja: la puerta misma. Vano: el hueco del muro donde va instalada.")[0].assertIsDisplayed()
        compose.onAllNodes(hasText("Medida de hoja") and hasClickAction()).assertCountEquals(2)
        compose.onAllNodes(hasText("Medida de vano") and hasClickAction()).assertCountEquals(2)
        compose.onNodeWithText("Las 2 puertas pendientes:").assertIsDisplayed()
        compose.onNode(hasText("todas de hoja") and hasClickAction()).assertIsDisplayed()
        compose.onRoot().captureRoboImage("build/capturas/items-medida-sin-tipo-360.png")
    }

    @Test fun sinModificarLaMedidaSoloSeAvisa() {
        mostrar(puertasSinTipo(), editable = false)
        compose.onAllNodesWithText("Tipo de medida no especificado en esta cotización.").assertCountEquals(2)
        compose.onAllNodes(hasText("Medida de hoja") and hasClickAction()).assertCountEquals(0)
    }

    @Test fun elEspecialSeTitulaConSuNombre() {
        val q = cotizacion("detalle-borrador").let { b ->
            b.copy(solicitudes = b.solicitudes.mapIndexed { i, s ->
                if (i == 0) s.copy(personalizado = Personalizado("PUERTA"), modelo = "Puerta vidriada", madera = "Roble", descripcion = "Con vidrio templado") else s
            })
        }
        mostrar(q, editable = true)
        compose.onNodeWithText("Puerta vidriada").assertIsDisplayed()
        compose.onNodeWithText("Producto especial · fuera de catálogo · Roble").assertIsDisplayed()
        compose.onNodeWithText("Con vidrio templado").assertIsDisplayed()
        compose.onNodeWithText("Otro cargo · no va a fábrica").assertIsDisplayed()
        compose.onRoot().captureRoboImage("build/capturas/items-especial-360.png")
    }

    @Test fun elProductoEspecialLlevaReferencias() {
        compose.setContent { Marco { AgregarProducto(true, null, LocalCotizador.current) {} } }
        compose.onNode(hasText("Crear producto especial") and hasClickAction()).performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Agregar imagen o dibujo de referencia").performScrollTo().assertIsDisplayed()
        compose.onNode(hasText("Galería") and hasClickAction()).performScrollTo().assertIsDisplayed()
        compose.onNode(hasText("Agregar al pedido") and hasClickAction()).assertIsEnabled()
        captureScreenRoboImage("build/capturas/items-especial-referencias-360.png")
    }

    @Test fun quitarUnaReferenciaPideConfirmacion() {
        val plano = ReferenciaItem("abc.pdf", "plano.pdf", "application/pdf", 1000)
        var guardadas: List<ReferenciaItem>? = null
        compose.setContent { Marco { Column(Modifier.padding(16.dp)) { ListaReferencias(listOf(plano), true, { guardadas = it }) } } }
        compose.onNodeWithContentDescription("Quitar plano.pdf").performClick()
        compose.waitForIdle()
        compose.onNodeWithText(
            "Se quitará «plano.pdf» de este producto. Las cotizaciones emitidas, revisiones o duplicados que ya la tengan la conservan.",
        ).assertExists()
        assertNull(guardadas)
        captureScreenRoboImage("build/capturas/items-eliminar-referencia-360.png")
        compose.onNode(hasText("Eliminar referencia") and hasClickAction()).performClick()
        compose.waitForIdle()
        assertEquals(emptyList(), guardadas)
    }

    @Test fun elPendienteMuestraSusPreguntasYLoEscritoSeCuenta() {
        val b = cotizacion("detalle-borrador")
        val q = b.copy(
            incompletos = listOf(Incompleto(0, Rechazo("modelo_desconocido"))),
            montos = b.montos.copy(lineas = b.montos.lineas.filter { it.indice != 0 }),
        )
        val panel = EstadoPanel()
        compose.setContent { Marco { CompositionLocalProvider(LocalEstadoPanel provides panel) { Items(q, editable = true) } } }
        compose.onNode(hasText("Completar producto") and hasClickAction()).performClick()
        compose.waitForIdle()
        val pregunta = preguntasDelItem(q, 0).first()
        compose.onNodeWithText(pregunta.texto, substring = true).assertExists()
        if (pregunta.alta != null) compose.onNode(hasText(textoBotonAlta(pregunta)!!) and hasClickAction()).assertExists()
        captureScreenRoboImage("build/capturas/items-pendiente-preguntas-360.png")
        compose.onNode(hasSetTextAction() and hasText("Descripción para el documento")).performTextReplacement("Puerta a pedido")
        compose.waitForIdle()
        assertEquals(1, panel.camposSinGuardar)
    }
}
