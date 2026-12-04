package cl.puertasneltume.cotizador.despachos

import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.platform.LocalContext
import cl.puertasneltume.cotizador.comun.AvisoPartes
import cl.puertasneltume.cotizador.comun.compartirArchivo
import kotlinx.coroutines.launch
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import cl.puertasneltume.cotizador.comun.vm
import cl.puertasneltume.cotizador.cotizar.ListaTransportistas
import cl.puertasneltume.cotizador.cotizar.rememberTransportistas
import cl.puertasneltume.cotizador.diseno.Aviso
import cl.puertasneltume.cotizador.diseno.BotonIcono
import cl.puertasneltume.cotizador.diseno.BotonTexto
import cl.puertasneltume.cotizador.diseno.Campo
import cl.puertasneltume.cotizador.diseno.EstadoVacio
import cl.puertasneltume.cotizador.diseno.Iconos
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.diseno.Pildora
import cl.puertasneltume.cotizador.diseno.TituloPantalla
import cl.puertasneltume.cotizador.diseno.TonoAviso

/** Despachos: los pedidos con nota de pedido, su despacho, su facturación y su etapa (src/app/despachos). */
@Composable
fun PantallaDespachos() {
    val vm = vm { DespachosViewModel(it) }
    val e by vm.estado.collectAsStateWithLifecycle()
    val transportistas = rememberTransportistas()
    // Al volver de un PDF o de la cotización, la ficha abierta se relee (un pago registrado afuera cambia su etapa).
    LaunchedEffect(Unit) { vm.alVolver() }
    ContenidoDespachos(e, vm, transportistas)
}

/** El listado sin el ViewModel propio de la pantalla (lo usan también las capturas). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ContenidoDespachos(e: EstadoDespachos, vm: DespachosViewModel, transportistas: ListaTransportistas) {
    val c = Neltume.colores
    val contexto = LocalContext.current
    val alcance = rememberCoroutineScope()
    var filtros by remember { mutableStateOf(false) }
    fun exportar(parte: Int? = null) = alcance.launch { vm.exportar(parte)?.let { compartirArchivo(contexto, it, "despachos.xlsx") } }
    val lista = rememberLazyListState()
    val cerca by remember { derivedStateOf { (lista.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0) >= lista.layoutInfo.totalItemsCount - 5 } }
    LaunchedEffect(cerca, e.filas.size) { if (cerca) vm.cargarMas() }

    Column(Modifier.fillMaxSize().background(c.papel)) {
        Column(Modifier.windowInsetsPadding(WindowInsets.statusBars).padding(horizontal = 16.dp, vertical = 8.dp)) {
            TituloPantalla(TITULO_DESPACHOS, subtitulo = BAJADA_DESPACHOS) {
                // «Descargar Excel» de la web: el listado con los filtros y el orden de la pantalla. Aquí, con la palabra «Excel» a la
                // vista: un ícono solo no le dice a quien no sabe de planillas qué se descarga.
                BotonTexto(if (e.exportandoParte == 0) "Preparando…" else "Excel", { exportar() }, icono = Iconos.Descargar, habilitado = !e.exportando && !e.cargando && e.total > 0)
            }
            Spacer(Modifier.height(12.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Campo(
                    e.filtros.q, vm::buscar, "Buscar", Modifier.weight(1f),
                    icono = Iconos.Buscar, largoMaximo = 200, placeholder = "N°, nota, cliente, RUT, dirección o guía",
                    final = if (e.filtros.q.isNotEmpty()) ({ BotonIcono(Iconos.Cerrar, "Borrar búsqueda", { vm.buscar("") }) }) else null,
                )
                Spacer(Modifier.width(8.dp))
                Box {
                    BotonIcono(
                        Iconos.Filtro, "Filtros", { filtros = true },
                        tono = if (e.filtrosHoja > 0) c.verde else c.tintaSuave,
                        fondo = if (e.filtrosHoja > 0) c.verdeVelo else c.tonal,
                    )
                    if (e.filtrosHoja > 0) Pildora("${e.filtrosHoja}", c.verde, c.sobreVerde, Modifier.align(Alignment.TopEnd))
                }
            }
        }
        ChipsEtapa(e, vm)
        if (!e.cargando) Text(
            conteoPedidos(e.total),
            style = MaterialTheme.typography.labelMedium,
            color = c.apagado,
            modifier = Modifier.padding(horizontal = 16.dp, vertical = 6.dp),
        )
        e.errorExportar?.let { Aviso(it, Modifier.padding(horizontal = 16.dp, vertical = 6.dp), TonoAviso.PELIGRO) }
        e.partesArchivo?.let { partes ->
            AvisoPartes(textoPartesDespachos(e.totalPartes ?: e.total, partes.size), partes, e.exportandoParte, { exportar(it) }, vm::cerrarPartes, Modifier.padding(horizontal = 16.dp, vertical = 6.dp))
        }
        e.error?.let { error ->
            Aviso(error, Modifier.padding(horizontal = 16.dp, vertical = 6.dp), TonoAviso.PELIGRO, titulo = "No se pudo cargar Despachos.") {
                BotonTexto("Reintentar", vm::recargar)
            }
        }
        PullToRefreshBox(e.recargando, vm::recargar, Modifier.fillMaxSize()) {
            when {
                e.cargando && e.filas.isEmpty() -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = c.verde) }
                e.filas.isEmpty() && e.error != null -> Unit
                e.filas.isEmpty() && e.filtros.activos -> EstadoVacio(
                    Iconos.Filtro, "Ningún pedido coincide con los filtros.", "",
                    accion = { BotonTexto("Limpiar filtros", vm::limpiar) },
                )
                e.filas.isEmpty() -> EstadoVacio(Iconos.Despachos, "No hay pedidos por despachar.", "Los pedidos aparecen aquí cuando se genera su nota de pedido.")
                else -> LazyColumn(
                    Modifier.fillMaxSize(),
                    state = lista,
                    contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 24.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    items(e.filas, key = { it.id }) { f -> TarjetaDespacho(f, { vm.abrir(f) }) }
                    if (e.cargandoMas) item {
                        Box(Modifier.fillMaxWidth().padding(16.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = c.verde) }
                    }
                }
            }
        }
    }
    if (filtros) HojaFiltrosDespachos(e, vm, transportistas) { filtros = false }
    e.seleccionada?.let { HojaGestionDespacho(it, e, vm, transportistas) }
}
