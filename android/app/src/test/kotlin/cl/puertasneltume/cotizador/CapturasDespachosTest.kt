package cl.puertasneltume.cotizador

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.navigation3.runtime.NavBackStack
import androidx.navigation3.runtime.NavKey
import androidx.test.core.app.ApplicationProvider
import cl.puertasneltume.cotizador.comun.Avisos
import cl.puertasneltume.cotizador.comun.LocalAvisos
import cl.puertasneltume.cotizador.comun.LocalContenedor
import cl.puertasneltume.cotizador.comun.LocalNavegador
import cl.puertasneltume.cotizador.cotizar.ListaTransportistas
import cl.puertasneltume.cotizador.datos.CifradorEnClaro
import cl.puertasneltume.cotizador.despachos.ContenidoDespachos
import cl.puertasneltume.cotizador.despachos.ContenidoFicha
import cl.puertasneltume.cotizador.despachos.DespachosViewModel
import cl.puertasneltume.cotizador.despachos.EJEMPLO_DESPACHOS
import cl.puertasneltume.cotizador.despachos.EstadoDespachos
import cl.puertasneltume.cotizador.despachos.HojaFiltrosDespachos
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.diseno.TemaNeltume
import cl.puertasneltume.cotizador.navegacion.Navegador
import cl.puertasneltume.cotizador.navegacion.Seccion
import cl.puertasneltume.cotizador.nucleo.api.FiltrosDespachos
import cl.puertasneltume.cotizador.nucleo.api.JsonNeltume
import cl.puertasneltume.cotizador.nucleo.modelo.AccionDespacho
import cl.puertasneltume.cotizador.nucleo.modelo.Detalle
import cl.puertasneltume.cotizador.nucleo.modelo.EstadoOperativo
import cl.puertasneltume.cotizador.nucleo.modelo.EstadoPasoDespacho.ACTUAL
import cl.puertasneltume.cotizador.nucleo.modelo.EstadoPasoDespacho.HECHO
import cl.puertasneltume.cotizador.nucleo.modelo.EstadoPasoDespacho.PENDIENTE
import cl.puertasneltume.cotizador.nucleo.modelo.EtapaFiltro
import cl.puertasneltume.cotizador.nucleo.modelo.FacturacionDespacho
import cl.puertasneltume.cotizador.nucleo.modelo.FilaDespacho
import cl.puertasneltume.cotizador.nucleo.modelo.IndicadorDespacho
import cl.puertasneltume.cotizador.nucleo.modelo.RespuestaDespachos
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
 * Capturas de Despachos con la respuesta de ejemplo de PLAN_DESPACHOS.md §2.4 (y tres variantes: lista para despacho
 * atrasada y sin guía, despachada y facturada, completada): listado vacío, con filas, con filtros, la hoja de filtros
 * y la ficha de un pedido, en un teléfono de 360 dp y en uno de 320 dp.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w360dp-h740dp-xxhdpi")
class CapturasDespachosTest {
    @get:Rule val regla = createComposeRule()

    private val contenedor by lazy {
        Contenedor(ApplicationProvider.getApplicationContext(), servidor = "http://127.0.0.1:9", cifrador = CifradorEnClaro())
    }
    private val respuesta by lazy { JsonNeltume.decodeFromString(RespuestaDespachos.serializer(), EJEMPLO_DESPACHOS) }
    private val produccion: FilaDespacho by lazy { respuesta.filas.single() }
    private val lista by lazy {
        produccion.copy(
            id = "b", numero = 398, cliente = produccion.cliente.copy(nombre = "María José Riquelme Fuentealba"),
            notas = produccion.notas.take(1).map { it.copy(etapa = "terminada") },
            despacho = produccion.despacho.copy(direccion = "Camino a Coñaripe Km 12, parcela 4, Panguipulli", destino = "Panguipulli", transporte = "Camión propio", fechaProgramada = "2026-12-01"),
            facturacion = FacturacionDespacho(documento = TipoDocumento.BOLETA),
            estadoOperativo = EstadoOperativo.LISTA_DESPACHO,
            etapa = produccion.etapa.copy(
                pasos = listOf(HECHO, HECHO, HECHO, ACTUAL, PENDIENTE), actual = 3, clave = EtapaFiltro.DESPACHADA, etiqueta = "Despachada",
                falta = "Atrasado: debía salir el 01-12.", indicadores = listOf(IndicadorDespacho.ATRASADO, IndicadorDespacho.SIN_GUIA),
                accion = AccionDespacho(
                    "despachada", null, "Registrar despacho", "¿Registrar el despacho?",
                    "Queda registrada la salida con {transportista}; los datos de despacho ya no se podrán editar.",
                ),
            ),
        )
    }
    private val despachada by lazy {
        produccion.copy(
            id = "c", numero = 377, cliente = produccion.cliente.copy(nombre = "Juan Pérez"),
            notas = produccion.notas.drop(1),
            despacho = produccion.despacho.copy(guia = "48211", seguimiento = "STK-99812", fechaSalida = "2026-11-30T15:00:00.000Z"),
            facturacion = produccion.facturacion.copy(estado = "facturada", tipo = TipoDocumento.FACTURA, identificadorExterno = "10233"),
            estadoOperativo = EstadoOperativo.DESPACHADA,
            etapa = produccion.etapa.copy(
                pasos = listOf(HECHO, HECHO, HECHO, HECHO, ACTUAL), actual = 4, clave = EtapaFiltro.COMPLETADA, etiqueta = "Completada",
                falta = "Salió el 30-11 por Starken. Falta confirmar la entrega.", indicadores = emptyList(),
                accion = AccionDespacho(
                    "completada", null, "Marcar como completada", "¿Completar la operación?",
                    "La operación queda «Completada»; solo faltará registrar la facturación si aún no está.",
                ),
            ),
        )
    }
    private val porFacturar by lazy {
        despachada.copy(
            id = "d", numero = 351, cliente = produccion.cliente.copy(nombre = "Inmobiliaria Los Coihues Limitada"),
            despacho = despachada.despacho.copy(guia = null, transporte = "Otro", direccion = null),
            facturacion = produccion.facturacion.copy(receptor = null),
            etapa = despachada.etapa.copy(
                falta = "Salió por la fábrica. Falta confirmar la entrega.",
                indicadores = listOf(IndicadorDespacho.SIN_GUIA, IndicadorDespacho.POR_FACTURAR, IndicadorDespacho.SIN_DATOS_FACTURACION),
            ),
        )
    }
    private val transportistas = ListaTransportistas(listOf("Starken", "Camión propio", "Retira el cliente"), false) {}

    @Composable
    private fun Marco(oscuro: Boolean = false, contenido: @Composable () -> Unit) {
        val alcance = rememberCoroutineScope()
        val navegador = remember { Navegador(Seccion.entries.associateWith { NavBackStack<NavKey>(it.raiz) }, Seccion.DESPACHOS) }
        TemaNeltume(oscuro) {
            CompositionLocalProvider(
                LocalContenedor provides contenedor,
                LocalNavegador provides navegador,
                LocalAvisos provides remember { Avisos(alcance) },
            ) { Box(Modifier.fillMaxSize().background(Neltume.colores.papel)) { contenido() } }
        }
    }

    private fun listado(archivo: String, e: EstadoDespachos, oscuro: Boolean = false) = captureRoboImage("build/capturas/$archivo.png") {
        Marco(oscuro) { ContenidoDespachos(e, remember { DespachosViewModel(contenedor) }, transportistas) }
    }

    private val conFilas by lazy {
        EstadoDespachos(
            filas = listOf(produccion, lista, despachada, porFacturar), total = 4, cargando = false,
            conteos = mapOf(EtapaFiltro.PRODUCCION to 1, EtapaFiltro.LISTA to 0, EtapaFiltro.DESPACHADA to 1, EtapaFiltro.COMPLETADA to 2),
        )
    }

    @Test fun vacio360() = listado("despachos-vacio-360", EstadoDespachos(cargando = false))

    @Test fun conFilas360() = listado("despachos-filas-360", conFilas)

    @Config(qualifiers = "w320dp-h640dp-xxhdpi")
    @Test fun conFilas320() = listado("despachos-filas-320", conFilas)

    @Test fun conFilasOscuro() = listado("despachos-filas-oscuro", conFilas, oscuro = true)

    @Test fun conFiltros360() = listado(
        "despachos-filtros-360",
        conFilas.copy(
            filtros = FiltrosDespachos(q = "Lingue", etapa = listOf(EtapaFiltro.PRODUCCION), fabrica = cl.puertasneltume.cotizador.nucleo.modelo.Fabrica.PANGUIPULLI, atrasados = true),
            filas = listOf(produccion), total = 1,
        ),
    )

    @Test fun sinCoincidencias360() = listado(
        "despachos-sin-coincidencias-360",
        EstadoDespachos(cargando = false, filtros = FiltrosDespachos(q = "Nuñez", sinGuia = true)),
    )

    @Test fun errorDeCarga360() = listado(
        "despachos-error-360",
        EstadoDespachos(cargando = false, error = "No se pudo conectar con el servidor. Revisa la conexión e intenta de nuevo."),
    )

    @Test fun hojaFiltros360() {
        regla.setContent {
            Marco {
                val vm = remember { DespachosViewModel(contenedor) }
                HojaFiltrosDespachos(conFilas.copy(filtros = FiltrosDespachos(transportista = "Starken", desde = "2026-12-01", orden = "-salida")), vm, transportistas) {}
            }
        }
        captureScreenRoboImage("build/capturas/despachos-hoja-filtros-360.png")
    }

    /** El detalle de una aprobada del contrato, como si fuera el del pedido (comentarios y despacho editable). */
    private fun detalle(f: FilaDespacho) = JsonNeltume.decodeFromString(
        Detalle.serializer(),
        javaClass.getResource("/contrato/respuestas/detalle-aprobada.json")!!.readText(),
    ).let { d -> d.copy(cotizacion = d.cotizacion.copy(id = f.id, estadoOperativo = f.estadoOperativo)) }

    private fun ficha(archivo: String, f: FilaDespacho) = captureRoboImage("build/capturas/$archivo.png") {
        Marco {
            val e = conFilas.copy(abierta = f.id, seleccionada = f, detalle = detalle(f))
            ContenidoFicha(f, e, remember { DespachosViewModel(contenedor) }, transportistas, { _, _ -> }, {}, puedeRetroceder = true) {}
        }
    }

    @Config(qualifiers = "w360dp-h2400dp-xxhdpi")
    @Test fun fichaProduccion360() = ficha("despachos-ficha-produccion-360", produccion)

    @Config(qualifiers = "w360dp-h2000dp-xxhdpi")
    @Test fun fichaDespachada360() = ficha("despachos-ficha-despachada-360", despachada)

    @Config(qualifiers = "w320dp-h2400dp-xxhdpi")
    @Test fun fichaListaAtrasada320() = ficha("despachos-ficha-lista-320", lista)
}
