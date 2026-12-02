package cl.puertasneltume.cotizador

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.unit.dp
import androidx.navigation3.runtime.NavBackStack
import androidx.navigation3.runtime.NavKey
import androidx.test.core.app.ApplicationProvider
import cl.puertasneltume.cotizador.comun.Avisos
import cl.puertasneltume.cotizador.comun.LocalAvisos
import cl.puertasneltume.cotizador.comun.LocalContenedor
import cl.puertasneltume.cotizador.comun.LocalNavegador
import cl.puertasneltume.cotizador.cotizar.CotizadorViewModel
import cl.puertasneltume.cotizador.cotizar.LocalCotizador
import cl.puertasneltume.cotizador.cotizar.SeccionSeguimiento
import cl.puertasneltume.cotizador.cotizar.operacion.CuerpoMotivo
import cl.puertasneltume.cotizador.cotizar.operacion.avisoAnularPago
import cl.puertasneltume.cotizador.cotizar.operacion.FacturacionOperacion
import cl.puertasneltume.cotizador.cotizar.operacion.HojaReparto
import cl.puertasneltume.cotizador.datos.CifradorEnClaro
import cl.puertasneltume.cotizador.diseno.BotonPrincipal
import cl.puertasneltume.cotizador.diseno.Hoja
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.diseno.TemaNeltume
import cl.puertasneltume.cotizador.navegacion.Navegador
import cl.puertasneltume.cotizador.navegacion.Seccion
import cl.puertasneltume.cotizador.nucleo.api.JsonNeltume
import cl.puertasneltume.cotizador.nucleo.modelo.Cotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.Detalle
import cl.puertasneltume.cotizador.nucleo.modelo.EstadoOperativo
import cl.puertasneltume.cotizador.nucleo.modelo.Facturacion
import cl.puertasneltume.cotizador.nucleo.modelo.ReceptorFacturacion
import cl.puertasneltume.cotizador.nucleo.modelo.TipoDocumento
import com.github.takahirom.roborazzi.captureRoboImage
import com.github.takahirom.roborazzi.captureScreenRoboImage
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Capturas del seguimiento del pedido en un teléfono de 360 dp: pasos con detalle, «Siguiente acción», facturación
 * (pendiente y facturada) y los diálogos de motivo. `./gradlew :app:recordRoborazziDebug` las guarda.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w360dp-h740dp-xxhdpi")
class CapturasOperacionTest {
    @get:Rule val regla = createComposeRule()

    private val contenedor by lazy {
        Contenedor(ApplicationProvider.getApplicationContext(), servidor = "http://127.0.0.1:9", cifrador = CifradorEnClaro())
    }

    private val aprobada: Cotizacion by lazy {
        JsonNeltume.decodeFromString(
            Detalle.serializer(),
            javaClass.getResource("/contrato/respuestas/detalle-aprobada.json")!!.readText(),
        ).cotizacion
    }

    private val receptor = ReceptorFacturacion("Constructora Lingue SpA", "76.543.210-3", "Construcción", "Camino Villarrica Km 4", "Pucón", "facturas@lingue.cl")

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

    private fun seguimiento(q: Cotizacion, archivo: String) = captureRoboImage("build/capturas/$archivo.png") {
        Marco {
            Column(Modifier.padding(12.dp)) { SeccionSeguimiento(LocalCotizador.current, q, ocupado = false, irADespacho = {}) }
        }
    }

    private fun facturacion(q: Cotizacion, archivo: String) = captureRoboImage("build/capturas/$archivo.png") {
        Marco {
            Column(Modifier.padding(12.dp).verticalScroll(rememberScrollState())) {
                Hoja { FacturacionOperacion(LocalCotizador.current, q, false, remember { BringIntoViewRequester() }, remember { FocusRequester() }) }
            }
        }
    }

    @Test fun seguimientoEnProduccion() = seguimiento(aprobada, "operacion-produccion-360")

    /** «Fecha del pago» sobre su botón y cada nota interna en una línea («fecha · usuario: texto»). */
    @Config(qualifiers = "w360dp-h2400dp-xxhdpi")
    @Test fun pagosYNotasInternas() = seguimiento(
        aprobada.copy(
            comentariosInternos = listOf(
                cl.puertasneltume.cotizador.nucleo.modelo.ComentarioInterno(
                    "c1", "2026-11-18T15:00:00.000Z", "El cliente retira el viernes; avisar a bodega antes de las 10.", "Administrador de prueba",
                ),
            ),
        ),
        "operacion-pagos-notas-360",
    )

    @Config(qualifiers = "w360dp-h1500dp-xxhdpi")
    @Test fun faltaTransportista() = seguimiento(
        aprobada.copy(
            estadoOperativo = EstadoOperativo.LISTA_DESPACHO,
            notas = aprobada.notas.map { it.copy(terminoProduccion = it.inicioProduccion) },
            pagos = aprobada.pagos.map { it.copy(monto = aprobada.montos.total) },
            despacho = aprobada.despacho?.copy(transporte = null),
        ),
        "operacion-transportista-360",
    )

    @Config(qualifiers = "w1280dp-h800dp-mdpi")
    @Test fun pasosConDetalleEnTablet() = seguimiento(aprobada, "operacion-pasos-tablet")

    @Config(qualifiers = "w360dp-h1500dp-xxhdpi")
    @Test fun facturaConDatosIncompletos() = facturacion(
        aprobada.copy(facturacion = Facturacion(documento = TipoDocumento.FACTURA, receptor = receptor.copy(giro = null, direccion = null))),
        "operacion-factura-incompleta-360",
    )

    @Config(qualifiers = "w360dp-h1500dp-xxhdpi")
    @Test fun boletaConFacturaPorCompletar() = facturacion(aprobada, "operacion-boleta-360")

    @Config(qualifiers = "w360dp-h1500dp-xxhdpi")
    @Test fun facturada() = facturacion(
        aprobada.copy(
            facturacion = Facturacion(
                estado = "facturada", documento = TipoDocumento.FACTURA, receptor = receptor,
                tipo = TipoDocumento.FACTURA, identificadorExterno = "1234", fecha = "2026-11-20",
            ),
        ),
        "operacion-facturada-360",
    )

    /** Un campo de texto dentro de un diálogo no deja quieto a Robolectric (le pasa también a DialogoCambiarNumero): el
     * cuerpo del diálogo se captura en una hoja, con su título y su botón. */
    private fun dialogo(archivo: String, titulo: String, aceptar: String, contenido: @Composable () -> Unit) =
        captureRoboImage("build/capturas/$archivo.png") {
            Marco {
                Column(Modifier.padding(16.dp)) {
                    Hoja {
                        Text(titulo, style = MaterialTheme.typography.headlineSmall, color = Neltume.colores.tinta)
                        Column(Modifier.padding(vertical = 12.dp)) { contenido() }
                        BotonPrincipal(aceptar, {})
                    }
                }
            }
        }

    @Test fun dialogoRetroceso() = dialogo("operacion-retroceso-360", "Volver al paso anterior", "Volver al paso anterior") {
        CuerpoMotivo(
            "La operación vuelve de «Lista para despacho» a «Pagada». El cambio y su motivo quedan en la actividad.",
            null, obligatorio = true, ejemplo = "Ej. se marcó por error", motivo = "",
            error = "Escribe el motivo: queda registrado en la actividad.",
        ) {}
    }

    @Test fun dialogoAnularPago() {
        val q = aprobada.copy(estadoOperativo = EstadoOperativo.EN_PRODUCCION)
        dialogo("operacion-anular-pago-360", "Anular el pago", "Anular pago") {
            CuerpoMotivo(
                "Se quitará el pago de $576.307 del 17 de noviembre de 2026 y ese monto volverá al saldo pendiente. Queda registrado en la actividad.",
                avisoAnularPago(q, q.pagos.single()), obligatorio = false, ejemplo = "Ej. monto mal ingresado", motivo = "", error = null,
            ) {}
        }
    }

    @OptIn(com.github.takahirom.roborazzi.ExperimentalRoborazziApi::class)
    @Test fun repartoEntreFabricas() {
        regla.setContent { Marco { HojaReparto(aprobada, generar = true, ocupado = false, vm = LocalCotizador.current) {} } }
        captureScreenRoboImage("build/capturas/operacion-reparto-360.png")
    }
}
