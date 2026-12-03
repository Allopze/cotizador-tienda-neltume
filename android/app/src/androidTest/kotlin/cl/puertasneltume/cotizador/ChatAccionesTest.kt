package cl.puertasneltume.cotizador

import android.graphics.Bitmap
import androidx.compose.ui.test.ExperimentalTestApi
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
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performTextClearance
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.printToString
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import cl.puertasneltume.cotizador.sesion.GestorDeClaves
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File

/**
 * Las acciones del chat general en la app, contra el servidor de pruebas (IA simulada, sin costo; ver
 * android/scripts/e2e.sh): crear un producto del catálogo con su costo y precio de venta, «emítela» con el diálogo de
 * emisión, un pago en una aprobada y «guarda este cliente». Cada acción se confirma en su diálogo y se comprueba el
 * resultado. Deja una captura de cada diálogo en los archivos de la app (capturas/), para revisarla a la vista.
 */
@OptIn(ExperimentalTestApi::class)
@RunWith(AndroidJUnit4::class)
class ChatAccionesTest {
    @get:Rule val compose = createEmptyComposeRule()

    @Before fun preparar() {
        GestorDeClaves.activo = false
        ActivityScenario.launch(MainActivity::class.java)
    }

    private fun esperar(texto: String, ms: Long = 30_000) {
        try {
            compose.waitUntilAtLeastOneExists(hasText(texto, substring = true), ms)
        } catch (e: Throwable) {
            val pantalla = runCatching { compose.onAllNodes(isRoot()).onFirst().printToString(maxDepth = 40) }.getOrDefault("")
            throw AssertionError("No apareció «$texto». En pantalla:\n$pantalla", e)
        }
    }
    private fun tocar(texto: String) = compose.onAllNodes(hasText(texto) and hasClickAction()).onFirst().performClick()
    /** El botón de un diálogo: el último con ese texto (lo que queda debajo del diálogo va antes). */
    private fun aceptar(texto: String) = compose.onAllNodes(hasText(texto) and hasClickAction()).onLast().performClick()

    /** Una captura de la pantalla en los archivos de la app: `adb pull` la trae para revisarla. */
    private fun capturar(nombre: String) {
        compose.waitForIdle()
        val instr = InstrumentationRegistry.getInstrumentation()
        val imagen = instr.uiAutomation.takeScreenshot() ?: return
        val dir = File(instr.targetContext.getExternalFilesDir(null), "capturas").apply { mkdirs() }
        File(dir, "$nombre.png").outputStream().use { imagen.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    /** Escribe en el chat y lo envía, como una persona. */
    private fun enviar(texto: String) {
        val campo = compose.onAllNodes(hasSetTextAction()).onFirst()
        campo.performTextClearance()
        campo.performTextInput(texto)
        compose.onNode(hasContentDescription("Enviar mensaje")).performClick()
    }

    private fun ingresar() {
        compose.waitUntil(30_000) {
            compose.onAllNodesWithText("Ingresar").fetchSemanticsNodes().isNotEmpty() ||
                compose.onAllNodesWithText("Cuéntame el pedido").fetchSemanticsNodes().isNotEmpty()
        }
        if (compose.onAllNodesWithText("Ingresar").fetchSemanticsNodes().isNotEmpty()) {
            compose.onNodeWithText("Correo electrónico").performTextInput("admin@neltume.test")
            compose.onNodeWithText("Contraseña").performTextInput("clave-e2e-segura-2026")
            compose.onNodeWithText("Contraseña").performImeAction()
        }
        esperar("Cuéntame el pedido")
    }

    @Test fun accionesDelChat() {
        ingresar()

        // 1. Producto nuevo del catálogo con costo y precio de venta: la ganancia la calcula el sistema.
        val modelo = "Lican" + ('a'..'j').shuffled().take(5).joinToString("")
        enviar("agrega al catálogo la puerta $modelo en lenga de 80 a 85 por 2,00, le cuesta 18.200 + iva y el precio de venta es 36.400 + iva")
        esperar("Agregar al catálogo", 60_000)
        esperar("Costo de fábrica sin IVA: $18.200")
        esperar("Precio de venta sin IVA: $36.400")
        esperar("Ganancia: 100 %")
        capturar("1-producto-dialogo")
        aceptar("Agregar al catálogo")
        esperar("Agregado al catálogo", 30_000)
        capturar("1-producto-listo")

        // 2. Un pedido y «emítela»: abre el mismo diálogo de emisión que el botón.
        // Con la conversación del producto en pantalla ya no está el ejemplo: el pedido se escribe.
        enviar("3 Huilo Huilo en oregón de 80 × 2,10 para Juan Pérez, Temuco")
        esperar("Agregué", 60_000)
        tocar("Cotización")
        esperar("Productos")
        tocar("Medida de hoja")
        esperar("Emitir y generar PDF")
        tocar("Pedido")
        enviar("emítela")
        esperar("Emitir la cotización", 60_000)
        capturar("2-emitir-dialogo")
        compose.onAllNodes((hasText("Emitir y generar PDF") or hasText("Emitir")) and hasClickAction()).onLast().performClick()
        esperar("Esperando la aprobación del cliente", 60_000)

        // 3. Aprobada: un pago por chat, confirmado en su diálogo. La aprobación se registra en la pestaña Cotización.
        tocar("Cotización")
        esperar("Registrar aprobación del cliente")
        tocar("Registrar aprobación del cliente")
        esperar("Documento para el cliente (opcional)")
        tocar("Registrar aprobación")
        esperar("Seguimiento del pedido", 30_000)
        compose.waitUntil(45_000) { compose.onAllNodesWithText("Ver PDF").fetchSemanticsNodes().isEmpty() }
        tocar("Conversación")
        enviar("el cliente pagó $100.000 por transferencia")
        esperar("¿Registrar el pago?", 60_000)
        esperar("Monto: $100.000")
        esperar("Observación: transferencia")
        capturar("3-pago-dialogo")
        aceptar("Registrar pago")
        esperar("Listo. Pago de $100.000", 30_000)
        capturar("3-pago-listo")

        // 4. «guarda este cliente»: Juan Pérez pasa a los clientes frecuentes.
        enviar("guarda este cliente")
        esperar("¿Registrar el cliente?", 60_000)
        esperar("Nombre: Juan Pérez")
        capturar("4-cliente-dialogo")
        aceptar("Registrar cliente")
        esperar("Listo. Se registra Juan Pérez", 30_000)
        capturar("4-cliente-listo")

        // La app recuerda la cotización abierta: se deja una nueva, para que la prueba siguiente parta como la primera.
        compose.onNode(hasContentDescription("Nueva cotización") and hasClickAction()).performClick()
        esperar("Cuéntame el pedido")
    }
}
