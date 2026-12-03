package cl.puertasneltume.cotizador

import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTextClearance
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.printToString
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import cl.puertasneltume.cotizador.sesion.GestorDeClaves
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonObject
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/**
 * Gestionar catálogo en la app: la lista muestra el precio de venta con que se cotiza (y si es fijo) y el editor lo
 * cambia o lo quita, como la web (tests/precio-venta-gestion.e2e.ts). Usa un producto propio de la corrida, creado por
 * la API, para no tocar el catálogo de las demás pruebas. Contra el servidor de pruebas de android/scripts/e2e.sh.
 */
@OptIn(ExperimentalTestApi::class)
@RunWith(AndroidJUnit4::class)
class GestionPrecioVentaTest {
    @get:Rule val compose = createEmptyComposeRule()

    private val api get() = ApplicationProvider.getApplicationContext<AppNeltume>().contenedor.api

    @Before fun preparar() {
        GestorDeClaves.activo = false
        ActivityScenario.launch(MainActivity::class.java)
    }

    private fun esperar(texto: String, ms: Long = 30_000) {
        try {
            compose.waitUntilAtLeastOneExists(hasText(texto, substring = true), ms)
        } catch (e: Throwable) {
            // Todas las ventanas: la hoja de edición es otra ventana.
            val raices = compose.onAllNodes(isRoot())
            val pantalla = (0 until runCatching { raices.fetchSemanticsNodes().size }.getOrDefault(0))
                .joinToString("\n--- ventana ---\n") { runCatching { raices[it].printToString(maxDepth = 40) }.getOrDefault("") }
            throw AssertionError("No apareció «$texto». En pantalla:\n$pantalla", e)
        }
    }
    private fun hastaQueSeVaya(texto: String, ms: Long = 30_000) =
        compose.waitUntil(ms) { compose.onAllNodes(hasText(texto, substring = true)).fetchSemanticsNodes().isEmpty() }
    /** Una captura en los archivos de la app (capturas/), para revisarla a la vista con `adb pull`. */
    private fun capturar(nombre: String) {
        compose.waitForIdle()
        val instr = androidx.test.platform.app.InstrumentationRegistry.getInstrumentation()
        val imagen = instr.uiAutomation.takeScreenshot() ?: return
        val dir = java.io.File(instr.targetContext.getExternalFilesDir(null), "capturas").apply { mkdirs() }
        java.io.File(dir, "$nombre.png").outputStream().use { imagen.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, it) }
    }

    /** La hoja de edición se cerró (su campo de precio de venta ya no está); si no, la falla muestra lo que dice. */
    private fun cerrada() {
        try {
            hastaQueSeVaya("Precio de venta sin IVA (opcional)")
        } catch (e: Throwable) {
            esperar("— la hoja de edición sigue abierta —", 1)
        }
    }
    /** Toca por la acción de accesibilidad (como TalkBack): un aviso flotante no lo tapa. */
    private fun tocar(m: SemanticsMatcher, ultimo: Boolean = false) {
        val todos = compose.onAllNodes(m and hasClickAction())
        (if (ultimo) todos.onLast() else todos.onFirst()).performSemanticsAction(SemanticsActions.OnClick)
    }
    private fun escribir(rotulo: String, texto: String) {
        val campo = compose.onAllNodes(hasText(rotulo) and hasSetTextAction()).onLast()
        campo.performTextClearance()
        if (texto.isNotEmpty()) campo.performTextInput(texto)
    }

    @Test fun precioDeVentaFijoEnGestionarCatalogo() {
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
        compose.waitUntilAtLeastOneExists(adentro, 30_000)

        // Un producto agregado a mano, con precio de venta fijo: cuesta $18.300 y se vende a $36.600. Precios propios:
        // otra prueba deja productos de $18.200 y $36.400 que la lista muestra antes de filtrar la búsqueda.
        val modelo = "Gestion" + ('a'..'j').shuffled().take(5).joinToString("")
        val codigo = runBlocking {
            val propuesta = api.catalogoAccion(buildJsonObject {
                put("tipo", "manual")
                putJsonObject("producto") {
                    put("modelo", modelo)
                    put("familia", "PUERTA")
                    put("madera", "LENGA")
                    put("tipo", null as String?)
                    put("medida", null as String?)
                    put("anchoMin", 0.8)
                    put("anchoMax", 0.85)
                    put("largo", 2.0)
                    put("precioNeto", 18300)
                    put("precioVenta", 36600)
                }
            })
            val confirmado = api.catalogoAccion(buildJsonObject {
                put("tipo", "confirmar")
                put("id", propuesta.getValue("id").jsonPrimitive.content)
            })
            (confirmado.getValue("producto") as kotlinx.serialization.json.JsonObject).getValue("codigo").jsonPrimitive.content
        }

        // Catálogo → Gestionar catálogo, buscado por su código.
        tocar(hasText("Catálogo"))
        esperar("Gestionar catálogo")
        tocar(hasText("Gestionar catálogo"))
        esperar("Buscar por código, modelo, madera o medida")
        escribir("Buscar por código, modelo, madera o medida", codigo)
        // La búsqueda filtra tras una pausa: hasta que quede solo este producto (antes se ven todos los agregados a mano).
        esperar("1 producto.")
        compose.waitUntil(30_000) { compose.onAllNodes(hasText("Editar") and hasClickAction()).fetchSemanticsNodes().size == 1 }
        esperar("Precio de venta sin IVA: $36.600 · precio fijo · ganancia 100 %")

        // Otro precio fijo: la ayuda dice la ganancia mientras se escribe.
        tocar(hasText("Editar"))
        esperar("Precio de venta sin IVA (opcional)")
        escribir("Precio de venta sin IVA (opcional)", "40.000")
        esperar("ganancia de 118,58 %")
        capturar("gestion-editor")
        tocar(hasText("Guardar cambios"), ultimo = true)
        // Hasta que se cierre la hoja («Guardando…» también quita «Guardar cambios»); con un error, la hoja sigue abierta.
        cerrada()
        esperar("Precio de venta sin IVA: $40.000 · precio fijo · ganancia 118,58 %")
        capturar("gestion-lista")
        // La fila sigue siendo de un producto agregado a mano (antes, tras guardar, se veía como de la planilla).
        esperar("Agregado a mano")

        // Vacío vuelve a la ganancia de su categoría.
        tocar(hasText("Editar"))
        esperar("Precio de venta sin IVA (opcional)")
        escribir("Precio de venta sin IVA (opcional)", "")
        tocar(hasText("Guardar cambios"), ultimo = true)
        // Hasta que se cierre la hoja («Guardando…» también quita «Guardar cambios»); con un error, la hoja sigue abierta.
        cerrada()
        hastaQueSeVaya("precio fijo")
        esperar("Agregado a mano")

        // Se vuelve a Cotizar (desde Gestionar no se ve la barra de abajo): la prueba siguiente parte desde ahí.
        tocar(hasContentDescription("Volver"))
        esperar("Gestionar catálogo")
        tocar(hasText("Cotizar"))
    }
}
