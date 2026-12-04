package cl.puertasneltume.cotizador

import cl.puertasneltume.cotizador.nucleo.api.FiltrosDespachos
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.isEnabled
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTextClearance
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.printToString
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import cl.puertasneltume.cotizador.comun.idNuevo
import cl.puertasneltume.cotizador.nucleo.reglas.textoNotaFila
import cl.puertasneltume.cotizador.nucleo.api.Acciones
import cl.puertasneltume.cotizador.nucleo.modelo.Cotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.Fabrica
import cl.puertasneltume.cotizador.nucleo.modelo.FilaDespacho
import cl.puertasneltume.cotizador.nucleo.modelo.LogisticaDespacho
import cl.puertasneltume.cotizador.nucleo.modelo.ReceptorFacturacion
import cl.puertasneltume.cotizador.nucleo.modelo.TipoMedida
import cl.puertasneltume.cotizador.nucleo.reglas.Fechas
import cl.puertasneltume.cotizador.nucleo.reglas.anticipoMinimo
import cl.puertasneltume.cotizador.nucleo.reglas.pesos
import cl.puertasneltume.cotizador.sesion.GestorDeClaves
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import java.time.LocalDate

/**
 * Despachos de punta a punta contra el servidor de pruebas: un pedido con una puerta de Panguipulli y otra de Santiago,
 * aprobado con factura, con anticipo y sus dos notas, hasta completado y vuelta atrás. La preparación (y lo que se
 * hace fuera de Despachos: pagos, la producción de Santiago y la fecha programada, que se elige en un calendario) va
 * por la API; lo de Despachos, tocando la pantalla. android/scripts/e2e.sh la corre.
 */
@OptIn(ExperimentalTestApi::class)
@RunWith(AndroidJUnit4::class)
class DespachosTest {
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

    private fun hastaQueSeVaya(texto: String, ms: Long = 30_000) {
        compose.waitUntil(ms) { compose.onAllNodes(hasText(texto, substring = true)).fetchSemanticsNodes().isEmpty() }
        compose.waitForIdle()
        Thread.sleep(600)
    }

    /** Toca el primer nodo con ese texto que esté a la vista, por la acción de accesibilidad (como TalkBack). */
    private fun tocar(m: SemanticsMatcher) {
        val todos = compose.onAllNodes(m and hasClickAction() and isEnabled())
        val n = todos.fetchSemanticsNodes().size
        val nodo = (0 until n).map { todos[it] }.firstOrNull { runCatching { it.assertIsDisplayed() }.isSuccess } ?: todos.onFirst()
        runCatching { nodo.performScrollTo() }
        nodo.performSemanticsAction(SemanticsActions.OnClick)
    }

    private fun tocar(texto: String) = tocar(hasText(texto))

    /** El botón de un diálogo: el último con ese texto (la ficha queda debajo con el mismo botón). */
    private fun aceptarDialogo(titulo: String, boton: String) {
        esperar(titulo)
        compose.onAllNodes(hasText(boton) and hasClickAction()).onLast().performSemanticsAction(SemanticsActions.OnClick)
        hastaQueSeVaya(titulo)
    }

    private fun escribir(rotulo: String, texto: String) {
        val campo = compose.onAllNodes(hasText(rotulo) and hasSetTextAction()).onLast()
        runCatching { campo.performScrollTo() }
        campo.performTextClearance()
        if (texto.isNotEmpty()) campo.performTextInput(texto)
    }

    private fun accion(cuerpo: JsonObject): Cotizacion = runBlocking { api.accion(cuerpo).cotizacion }
    private fun fila(id: String): FilaDespacho = runBlocking { api.filaDespacho(id) }!!

    private fun diaMes(d: LocalDate) = "%02d-%02d".format(d.dayOfMonth, d.monthValue)

    private fun cerrarFicha() {
        compose.onAllNodes(hasContentDescription("Cerrar") and hasClickAction()).onLast().performSemanticsAction(SemanticsActions.OnClick)
        hastaQueSeVaya("Comentarios internos")
    }

    /** Vuelve a buscar (relee el listado con lo que cambió por la API) y abre la ficha del pedido. */
    private fun buscarYAbrir(busqueda: String, numero: Int) {
        escribir("Buscar", "")
        escribir("Buscar", busqueda)
        val tarjeta = hasText("N° $numero")
        esperarNodo(tarjeta, "N° $numero")
        tocar(tarjeta)
        esperar("Comentarios internos")
    }

    @Test fun pedidoDeDosFabricasHastaCompletarYVolver() {
        // Ingresar (si la sesión de otra prueba sigue viva, ya se está adentro).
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

        // 1-3. Por la API: una puerta de Panguipulli y otra de Santiago; emitida, aprobada con dirección y factura;
        // anticipo del 50 % y las dos notas de pedido.
        val sello = System.currentTimeMillis() % 1_000_000
        val cliente = "Despachos E2E $sello"
        val razon = "Constructora Despachos $sello SpA"
        var q = accion(Acciones.agregarProducto("HUIL-O-3-B", 1, 0.8, 2.1, TipoMedida.HOJA, nuevoId = idNuevo()))
        q = accion(Acciones.agregarProducto("HUIL-O-2-B", 1, 0.7, 2.1, TipoMedida.HOJA, id = q.id, actualizada = q.actualizada))
        q = accion(Acciones.editar(q.id, q.actualizada) {
            cliente("nombre", cliente)
            cliente("rut", "76.543.210-3")
            cliente("comuna", "Temuco")
        })
        q = accion(Acciones.asignarFabricas(q.id, q.actualizada, mapOf(0 to Fabrica.PANGUIPULLI, 1 to Fabrica.SANTIAGO)))
        q = accion(Acciones.emitir(q.id, q.actualizada))
        q = accion(Acciones.aprobar(
            q.id, q.actualizada,
            // Con quien recibe: la nota de Panguipulli no se genera sin él (datos ficticios, como en las E2E de la web).
            despacho = buildJsonObject {
                put("direccion", "Los Robles 1, Temuco")
                put("recibeNombre", "Ana Soto")
                put("recibeRut", "11.111.111-1")
                put("recibeTelefono", "+56 9 1234 5678")
            },
            facturacion = buildJsonObject {
                put("documento", "factura")
                put("receptor", Acciones.receptorJson(ReceptorFacturacion(razon, "76.543.210-3", "Construcción", "Los Robles 1", "Temuco", null)))
            },
        ))
        q = accion(Acciones.pago(q.id, q.actualizada, anticipoMinimo(q.montos.total), null, null))
        q = accion(Acciones.generarNota(q.id, q.actualizada))
        val id = q.id
        val numero = q.numero!!

        // 4. En Despachos: la etapa, las dos notas y la facturación.
        tocar("Despachos")
        esperarNodo(hasText("Buscar") and hasSetTextAction(), "Buscar")
        buscarYAbrir(cliente, numero)
        esperar("Producción · Falta que Panguipulli y Santiago inicien la producción.")
        esperar(fila(id).notas.joinToString(" · ") { textoNotaFila(it) })
        esperar("Factura · $razon")
        cerrarFicha()

        // 5. Santiago inicia y termina (por la API, como lo haría el seguimiento de la cotización).
        var f = fila(id)
        q = accion(Acciones.operacion(id, f.actualizada, "iniciar_produccion", Fabrica.SANTIAGO))
        q = accion(Acciones.operacion(id, q.actualizada, "produccion_terminada", Fabrica.SANTIAGO))
        buscarYAbrir(cliente, numero)
        esperar("Santiago terminó; falta Panguipulli.")

        // 6. Panguipulli, con la acción principal de la ficha.
        tocar("Iniciar producción en Panguipulli")
        aceptarDialogo("¿Iniciar producción en Panguipulli?", "Iniciar producción en Panguipulli")
        esperar("Marcar producción terminada en Panguipulli")
        tocar("Marcar producción terminada en Panguipulli")
        aceptarDialogo("¿Producción terminada en Panguipulli?", "Marcar producción terminada en Panguipulli")
        f = fila(id)
        esperar("Lista para despacho · Falta pagar el saldo: ${pesos(f.montos.saldo)}.")
        cerrarFicha()

        // 7. El saldo (por la API) y «Marcar lista para despacho».
        accion(Acciones.pago(id, f.actualizada, f.montos.saldo, null, null))
        buscarYAbrir(cliente, numero)
        tocar("Marcar lista para despacho")
        aceptarDialogo("¿Lista para despacho?", "Marcar lista para despacho")
        esperar("Registrar despacho")
        cerrarFicha()

        // 8. Programada para ayer (la fecha se elige en un calendario: por la API) → «Atrasado».
        val hoy = Fechas.hoyLocal()
        f = fila(id)
        accion(Acciones.logisticaDespacho(id, f.actualizada, f.despacho, LogisticaDespacho(hoy.minusDays(1).toString(), null, null)))
        escribir("Buscar", "")
        escribir("Buscar", cliente)
        esperar("Atrasado: debía salir el ${diaMes(hoy.minusDays(1))}.")
        esperarNodo(hasText("Atrasado"), "chip Atrasado")

        // 9. Mañana, y el transportista anotado en la ficha.
        f = fila(id)
        accion(Acciones.logisticaDespacho(id, f.actualizada, f.despacho, LogisticaDespacho(hoy.plusDays(1).toString(), null, null)))
        buscarYAbrir(cliente, numero)
        tocar("Otro")
        esperarNodo(hasText("Nombre del transportista") and hasSetTextAction(), "Nombre del transportista")
        escribir("Nombre del transportista", "Transportes E2E")
        tocar(hasTestTag("guardar-despacho"))
        esperar("Sale el ${diaMes(hoy.plusDays(1))} por Transportes E2E.")

        // 10. Registrar el despacho sin guía → «Sin guía».
        tocar("Registrar despacho")
        esperar("Fecha de salida")
        compose.onAllNodes(hasText("Registrar despacho") and hasClickAction()).onLast().performSemanticsAction(SemanticsActions.OnClick)
        aceptarDialogo("¿Registrar el despacho?", "Registrar despacho")
        esperar("Marcar como completada")
        esperar("Sin guía")

        // 11. Guía y seguimiento después de despachar; la búsqueda por guía lo encuentra.
        val guia = "G$sello"
        escribir("N° de guía", guia)
        escribir("N° de seguimiento", "S$sello")
        tocar(hasTestTag("guardar-logistica"))
        esperar("Logística guardada.")
        cerrarFicha()
        // El Excel que descarga «Descargar Excel» (mismos filtros de la pantalla, sin página): el servidor lo entrega como
        // .xlsx y trae el pedido buscado. Se pide por la API: el botón abre el menú de compartir de Android, fuera de la app.
        val excel = runBlocking { api.exportarDespachosExcel(FiltrosDespachos(q = guia)) }
        assertTrue("Nombre del Excel: ${excel.nombre}", excel.nombre?.matches(Regex("""despachos-\d{4}-\d{2}-\d{2}\.xlsx""")) == true)
        assertTrue("Tipo del Excel: ${excel.tipo}", excel.tipo?.startsWith("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet") == true)
        // Un .xlsx es un zip: la hoja trae los títulos y el pedido buscado (con su guía y su N° de seguimiento).
        val hoja = java.util.zip.ZipInputStream(excel.bytes.inputStream()).use { zip ->
            generateSequence { zip.nextEntry }.first { it.name == "xl/worksheets/sheet1.xml" }.let { zip.readBytes().toString(Charsets.UTF_8) }
        }
        assertTrue("Excel con un pedido: ${hoja.take(300)}", hoja.contains(">Pedido<") && hoja.contains(">Cliente<") && hoja.contains(guia) && hoja.contains("S$sello"))
        assertTrue("Excel con una sola fila de datos", Regex("""<row r="\d+"""").findAll(hoja).count() == 2)
        buscarYAbrir(guia, numero)

        // 12. Completar: sale de la vista por omisión y vuelve con «Ver completados».
        tocar("Marcar como completada")
        aceptarDialogo("¿Completar la operación?", "Marcar como completada")
        esperar("Completada · ")
        // Completado, la logística solo se lee, como en la web: sin campos ni «Guardar logística».
        hastaQueSeVaya("Guardar logística")
        esperar(guia)
        assertTrue("La guía ya no se edita", compose.onAllNodes(hasText("N° de guía") and hasSetTextAction()).fetchSemanticsNodes().isEmpty())
        cerrarFicha()
        esperar("Ningún pedido coincide con los filtros.")
        // «Ver completados» es el último chip de una fila que se desliza: se desliza hasta él, como haría la persona.
        compose.onNodeWithTag("chips-etapa").performScrollToNode(hasText("Ver completados"))
        tocar("Ver completados")
        esperarNodo(hasText("N° $numero"), "N° $numero")

        // «Limpiar filtros» también apaga «Ver completados», como la web: buscando de nuevo, el pedido no aparece.
        tocar(hasContentDescription("Filtros"))
        tocar("Limpiar filtros")
        hastaQueSeVaya("N° $numero")
        escribir("Buscar", cliente)
        esperar("Ningún pedido coincide con los filtros.")
        compose.onNodeWithTag("chips-etapa").performScrollToNode(hasText("Ver completados"))
        tocar("Ver completados")
        esperarNodo(hasText("N° $numero"), "N° $numero")

        // 13. «Volver al paso anterior» con motivo: vuelve a despachada y queda en la actividad.
        tocar(hasText("N° $numero"))
        esperar("Volver al paso anterior")
        tocar("Volver al paso anterior")
        esperar("Motivo")
        val motivo = "Se completó por error ($sello)"
        escribir("Motivo", motivo)
        aceptarDialogo("La operación vuelve de", "Volver al paso anterior")
        esperar("Falta confirmar la entrega.")
        // La actividad de la ficha, plegada al final como en la web, muestra el retroceso con su motivo.
        tocar(hasText("Actividad") and hasClickAction())
        esperar(motivo)
        val eventos = runBlocking { api.detalle(id).eventos }
        assertTrue("La actividad registra el retroceso: $eventos", eventos.any { it.detalle?.contains(motivo) == true })
    }
}
