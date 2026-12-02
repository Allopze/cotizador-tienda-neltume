package cl.puertasneltume.cotizador

import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isEnabled
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextClearance
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.printToString
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import cl.puertasneltume.cotizador.nucleo.api.FiltrosHistorial
import cl.puertasneltume.cotizador.nucleo.modelo.EstadoCotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.ResumenCotizacion
import cl.puertasneltume.cotizador.sesion.GestorDeClaves
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/**
 * Los tres casos que pidió Neltume («editar el nombre de un producto», «agregar flete» y «modificar una cotización ya
 * emitida para que se haga otra»), de punta a punta contra el servidor de pruebas, en un solo flujo con estado: cada paso
 * parte del resultado del anterior. android/scripts/e2e.sh la corre y después comprueba, por la API del servidor de
 * pruebas, que el PDF de la revisión trae el nombre editado y la línea de flete (scripts/e2e-movil-pdf.ts, con estos
 * mismos textos).
 */
@OptIn(ExperimentalTestApi::class)
@RunWith(AndroidJUnit4::class)
class ParidadAppWebTest {
    @get:Rule val compose = createEmptyComposeRule()

    private val api get() = ApplicationProvider.getApplicationContext<AppNeltume>().contenedor.api

    @Before fun preparar() {
        GestorDeClaves.activo = false
        ActivityScenario.launch(MainActivity::class.java)
    }

    private fun esperar(texto: String, ms: Long = 30_000) = esperarNodo(hasText(texto, substring = true), texto, ms)

    private fun esperarNodo(m: SemanticsMatcher, nombre: String, ms: Long = 30_000) {
        try {
            compose.waitUntilAtLeastOneExists(m, ms)
        } catch (e: Throwable) {
            val raices = compose.onAllNodes(isRoot())
            val pantalla = (0 until runCatching { raices.fetchSemanticsNodes().size }.getOrDefault(0))
                .joinToString("\n--- ventana ---\n") { runCatching { raices[it].printToString(maxDepth = 40) }.getOrDefault("") }
            throw AssertionError("No apareció «$nombre». En pantalla:\n$pantalla", e)
        }
    }

    private fun sinAvisos() = compose.waitUntil(20_000) { compose.onAllNodesWithText("Ver PDF").fetchSemanticsNodes().isEmpty() }

    /** Toca el primer nodo con ese texto que esté a la vista (el chat y la cotización son páginas lado a lado). */
    private fun tocar(texto: String) {
        val todos = compose.onAllNodes(hasText(texto) and hasClickAction() and isEnabled())
        val n = todos.fetchSemanticsNodes().size
        val nodo = (0 until n).map { todos[it] }.firstOrNull { runCatching { it.assertIsDisplayed() }.isSuccess } ?: todos.onFirst()
        runCatching { nodo.performScrollTo() } // solo si está dentro de una lista o columna desplazable
        nodo.performClick()
    }

    /** Escribe en el campo con ese rótulo, reemplazando lo que tenía. */
    private fun escribir(rotulo: String, texto: String) {
        val campo = compose.onAllNodes(hasText(rotulo) and hasSetTextAction()).onFirst()
        runCatching { campo.performScrollTo() }
        campo.performTextClearance()
        if (texto.isNotEmpty()) campo.performTextInput(texto)
    }

    /** «Emitir y generar PDF» en la barra y confirmar en el diálogo de emisión. */
    private fun emitir() {
        tocar("Emitir y generar PDF")
        esperar("Emitir la cotización")
        // El botón del diálogo es el último con ese texto (la barra queda debajo del diálogo).
        compose.onAllNodes((hasText("Emitir y generar PDF") or hasText("Emitir")) and hasClickAction()).onLast().performClick()
    }

    private fun listado(): List<ResumenCotizacion> = runBlocking { api.listado(FiltrosHistorial(), porPagina = 100).cotizaciones }

    @Test fun nombreFleteYRevisionDeUnaEmitida() {
        // Ingresar (si la sesión de otra prueba sigue viva, ya se está adentro, quizá con una cotización abierta).
        val adentro = hasContentDescription("Nueva cotización")
        compose.waitUntil(30_000) {
            compose.onAllNodesWithText("Ingresar").fetchSemanticsNodes().isNotEmpty() ||
                compose.onAllNodes(adentro).fetchSemanticsNodes().isNotEmpty()
        }
        if (compose.onAllNodes(adentro).fetchSemanticsNodes().isEmpty()) {
            compose.onNodeWithText("Correo electrónico").performTextInput("admin@neltume.test")
            compose.onNodeWithText("Contraseña").performTextInput("clave-e2e-segura-2026")
            compose.onNodeWithText("Contraseña").performImeAction()
        }
        esperarNodo(adentro, "Nueva cotización")
        // Empezar de cero aunque otra prueba haya dejado una cotización abierta.
        if (compose.onAllNodes(adentro and isEnabled()).fetchSemanticsNodes().isNotEmpty())
            compose.onAllNodes(adentro).onFirst().performClick()
        esperar("Cuéntame el pedido")

        // 1. Crear un borrador agregando una puerta del catálogo, sin el asistente.
        tocar("Cotización")
        esperar("Agregar producto del catálogo")
        tocar("Agregar producto del catálogo")
        esperarNodo(hasText("Busca por modelo, madera, medida o código") and hasSetTextAction(), "buscador del catálogo")
        escribir("Busca por modelo, madera, medida o código", "HUIL-O-3-B")
        esperar("HUIL-O-3-B ·")
        compose.onAllNodes(hasText("HUIL-O-3-B ·", substring = true)).onFirst().performClick()
        esperar("Agregar al pedido")
        compose.onNode(hasContentDescription("Medida de Hoja", substring = true)).also { n -> runCatching { n.performScrollTo() } }.performClick()
        tocar("Agregar al pedido")
        esperar("Editar detalles", 30_000)
        val borrador = listado().first { it.estado == EstadoCotizacion.BORRADOR }

        // 2. Cambiar la descripción para el documento.
        tocar("Editar detalles")
        esperar("Descripción para el documento")
        escribir("Descripción para el documento", "Puerta principal E2E")
        tocar("Guardar cambios")
        esperar("Puerta principal E2E")

        // 3. Convertirla en producto especial (conserva el precio y deja de estar en el catálogo).
        tocar("Editar detalles")
        esperar("Convertir en producto especial")
        tocar("Convertir en producto especial")
        esperar("Nombre del producto")

        // 4. Cambiarle el nombre. La descripción se vacía para que el documento vuelva a seguir al ítem (con ella
        //    fijada, el PDF imprime la descripción escrita a mano, no el nombre: descripcionAGuardar).
        escribir("Nombre del producto", "Castaya vidriada E2E")
        escribir("Descripción para el documento", "")
        tocar("Guardar cambios")
        esperar("Castaya vidriada E2E")

        // 5. Agregar flete: descripción, 2 × unitario.
        tocar("Agregar flete")
        esperar("Unitario sin IVA")
        escribir("Descripción", "Flete a Temuco E2E")
        escribir("Cantidad", "2")
        escribir("Unitario sin IVA", "15000")
        tocar("Guardar flete")
        esperar("Flete a Temuco E2E")

        // 6. Emitir.
        emitir()
        esperar("Esperando la aprobación del cliente", 60_000)
        sinAvisos()
        val emitida = listado().first { it.id == borrador.id }
        assertEquals(EstadoCotizacion.EMITIDA, emitida.estado)
        val numero = assertNotNull(emitida.numero).let { emitida.numero!! }

        // 7. «Modificar» sin hacer scroll y cambiar una cantidad: el primer cambio crea la revisión en borrador.
        tocar("Modificar")
        esperar("Terminar")
        tocar("Editar detalles")
        esperar("Guardar cambios")
        escribir("Cantidad", "3")
        tocar("Guardar cambios")
        compose.waitUntil(30_000) { listado().any { it.estado == EstadoCotizacion.BORRADOR && it.origen == numero } }
        val revision = listado().first { it.estado == EstadoCotizacion.BORRADOR && it.origen == numero }
        assertEquals("La original sigue emitida mientras la revisión es borrador", EstadoCotizacion.EMITIDA, listado().first { it.id == emitida.id }.estado)

        // 8. Emitir la revisión: la original queda reemplazada y su PDF se conserva.
        esperar("Emitir y generar PDF")
        emitir()
        compose.waitUntil(60_000) { listado().any { it.id == revision.id && it.estado == EstadoCotizacion.EMITIDA } }
        val emitidaRevision = listado().first { it.id == revision.id }
        assertEquals(numero, emitidaRevision.origen)
        val original = listado().first { it.id == emitida.id }
        assertEquals(EstadoCotizacion.REEMPLAZADA, original.estado)
        assertEquals(emitidaRevision.numero, original.reemplazadaPor)
        assertEquals("El PDF de la original se conserva", emitida.pdf, original.pdf)

        // 9. Abrir el PDF de la revisión (su contenido lo revisa scripts/e2e-movil-pdf.ts por la API de pruebas).
        esperar("Ver PDF", 30_000)
        compose.onAllNodes(hasText("Ver PDF") and hasClickAction()).onFirst().performClick()
        esperar("Cotización N° ${emitidaRevision.numero}", 30_000)
    }
}
