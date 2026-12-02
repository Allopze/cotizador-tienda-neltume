package cl.puertasneltume.cotizador.historial

import cl.puertasneltume.cotizador.nucleo.modelo.EstadoCotizacion
import cl.puertasneltume.cotizador.nucleo.reglas.ParteCsv
import android.content.Intent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import cl.puertasneltume.cotizador.comun.LocalNavegador
import cl.puertasneltume.cotizador.comun.vm
import cl.puertasneltume.cotizador.cotizar.LocalCotizador
import cl.puertasneltume.cotizador.cotizar.SelectorFecha
import cl.puertasneltume.cotizador.diseno.Aviso
import cl.puertasneltume.cotizador.diseno.BotonIcono
import cl.puertasneltume.cotizador.diseno.BotonPrincipal
import cl.puertasneltume.cotizador.diseno.BotonSecundario
import cl.puertasneltume.cotizador.diseno.BotonTexto
import cl.puertasneltume.cotizador.diseno.Campo
import cl.puertasneltume.cotizador.diseno.ChipFiltro
import cl.puertasneltume.cotizador.diseno.Iconos
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.diseno.Pildora
import cl.puertasneltume.cotizador.diseno.Rotulo
import cl.puertasneltume.cotizador.diseno.TituloPantalla
import cl.puertasneltume.cotizador.diseno.TituloSeccion
import cl.puertasneltume.cotizador.diseno.TonoAviso
import cl.puertasneltume.cotizador.navegacion.Ruta
import cl.puertasneltume.cotizador.nucleo.api.Descarga
import cl.puertasneltume.cotizador.nucleo.modelo.ResumenCotizacion
import cl.puertasneltume.cotizador.nucleo.reglas.Fechas
import cl.puertasneltume.cotizador.nucleo.reglas.etiquetaComercial
import cl.puertasneltume.cotizador.nucleo.reglas.etiquetaOperativo
import cl.puertasneltume.cotizador.nucleo.reglas.numeroCotizacion
import cl.puertasneltume.cotizador.nucleo.reglas.plural
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

/** Historial de cotizaciones: buscar, filtrar, abrir, duplicar, ver la actividad y exportar. */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun PantallaHistorial() {
    val c = Neltume.colores
    val vm = vm { HistorialViewModel(it) }
    val e by vm.estado.collectAsStateWithLifecycle()
    val navegador = LocalNavegador.current
    val cotizador = LocalCotizador.current
    val contexto = LocalContext.current
    val alcance = rememberCoroutineScope()
    var filtros by remember { mutableStateOf(false) }
    var actividad by remember { mutableStateOf<ResumenCotizacion?>(null) }
    val lista = rememberLazyListState()
    val cerca by remember { derivedStateOf { (lista.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0) >= lista.layoutInfo.totalItemsCount - 5 } }
    LaunchedEffect(cerca, e.items.size) { if (cerca) vm.cargarMas() }

    fun entregarCsv(d: Descarga) = alcance.launch {
        val nombre = d.nombre ?: "historial.csv"
        val archivo = withContext(Dispatchers.IO) {
            File(File(contexto.cacheDir, "exportaciones").apply { mkdirs() }, nombre).apply { writeBytes(d.bytes) }
        }
        val uri = FileProvider.getUriForFile(contexto, "${contexto.packageName}.archivos", archivo)
        contexto.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).apply {
            type = "text/csv"
            putExtra(Intent.EXTRA_STREAM, uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }, "Guardar o enviar el CSV"))
    }
    fun exportar(parte: Int? = null) = alcance.launch { vm.exportar(parte)?.let { entregarCsv(it) } }

    Column(Modifier.fillMaxSize().background(c.papel)) {
        Column(Modifier.windowInsetsPadding(WindowInsets.statusBars).padding(horizontal = 16.dp, vertical = 8.dp)) {
            TituloPantalla("Historial", subtitulo = if (e.cargando) null else plural(e.total, if (e.filtros.activos) "resultado" else "registro")) {
                // Directorio de clientes, como el botón «Clientes» de historial.tsx (ya no está en la barra).
                BotonTexto("Clientes", { navegador.empujar(Ruta.Clientes) }, icono = Iconos.Clientes)
                BotonIcono(Iconos.Descargar, if (e.exportandoParte == 0) "Exportando…" else "Exportar CSV", { exportar() }, habilitado = !e.exportando && !e.cargando && e.total > 0)
            }
            Spacer(Modifier.height(12.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Campo(e.q, vm::buscar, "Buscar N°, cliente, RUT, teléfono o producto", Modifier.weight(1f), icono = Iconos.Buscar, largoMaximo = 200,
                    final = if (e.q.isNotEmpty()) ({ BotonIcono(Iconos.Cerrar, "Borrar búsqueda", { vm.buscar("") }) }) else null)
                Spacer(Modifier.width(8.dp))
                Box {
                    BotonIcono(Iconos.Filtro, "Filtros", { filtros = true }, tono = if (e.filtrosHoja > 0) c.verde else c.tintaSuave, fondo = if (e.filtrosHoja > 0) c.verdeVelo else c.tonal)
                    if (e.filtrosHoja > 0) Pildora("${e.filtrosHoja}", c.verde, c.sobreVerde, Modifier.align(Alignment.TopEnd))
                }
            }
        }
        LazyRow(contentPadding = PaddingValues(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            items(FiltroEstado.entries) { f ->
                ChipFiltro(f.etiqueta, e.filtro == f, {
                    if (f == FiltroEstado.PAPELERA) navegador.empujar(Ruta.Papelera) else vm.cambiar { it.copy(filtro = f) }
                })
            }
        }
        e.filtro.ayuda?.takeIf { e.filtro != FiltroEstado.PAPELERA }?.let {
            Text(it, style = MaterialTheme.typography.bodySmall, color = c.apagado, modifier = Modifier.padding(horizontal = 16.dp, vertical = 6.dp))
        }
        e.errorExportar?.let { Aviso(it, Modifier.padding(horizontal = 16.dp, vertical = 6.dp), TonoAviso.PELIGRO) }
        e.partesCsv?.let { partes ->
            Aviso(textoPartes(e.totalCsv ?: e.total, partes.size), Modifier.padding(horizontal = 16.dp, vertical = 6.dp), TonoAviso.ATENCION) {
                FlowRow(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    partes.forEach { p ->
                        BotonSecundario(if (e.exportandoParte == p.parte) "Exportando…" else textoBotonParte(p), { exportar(p.parte) }, habilitado = !e.exportando)
                    }
                    BotonTexto("Cerrar", vm::cerrarPartes)
                }
            }
        }
        e.error?.let { error ->
            Aviso(error, Modifier.padding(horizontal = 16.dp, vertical = 6.dp), TonoAviso.PELIGRO) {
                BotonTexto("Reintentar", vm::recargar)
            }
        }
        PullToRefreshBox(e.recargando, vm::recargar, Modifier.fillMaxSize()) {
            when {
                e.cargando && e.items.isEmpty() -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = c.verde) }
                e.items.isEmpty() && e.filtros.activos -> Vacio("Sin resultados.") { BotonTexto("Limpiar filtros", vm::limpiar) }
                e.items.isEmpty() -> if (e.error == null) Vacio("Aquí encontrarás las cotizaciones que vayas preparando.")
                else -> LazyColumn(
                    state = lista,
                    contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 24.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    gruposPorMes(e.items).forEachIndexed { i, (mes, filas) ->
                        stickyHeader(key = "mes-$i-$mes") {
                            Text(
                                mes,
                                style = MaterialTheme.typography.titleSmall,
                                color = c.apagado,
                                modifier = Modifier.fillMaxWidth().background(c.papel).padding(vertical = 6.dp),
                            )
                        }
                        items(filas, key = { it.id }) { r ->
                            FilaHistorial(
                                r,
                                abrir = { navegador.abrirCotizacion(r.id) },
                                duplicar = {
                                    cotizador.duplicar(r.id, r.numero)
                                    navegador.ir(cl.puertasneltume.cotizador.navegacion.Seccion.COTIZAR)
                                },
                                verActividad = { actividad = r },
                                verPdf = r.pdf?.let { pdf -> { navegador.empujar(Ruta.Documento(pdf, "Cotización ${numeroCotizacion(r.numero)}", r.estado == EstadoCotizacion.EMITIDA || r.estado == EstadoCotizacion.APROBADA)) } },
                            )
                        }
                    }
                    if (e.cargandoMas) item { Box(Modifier.fillMaxWidth().padding(16.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = c.verde) } }
                }
            }
        }
    }
    if (filtros) HojaFiltros(e, vm) { filtros = false }
    actividad?.let { r -> HojaActividad(r, vm) { actividad = null } }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
private fun HojaFiltros(e: EstadoHistorial, vm: HistorialViewModel, alCerrar: () -> Unit) {
    val c = Neltume.colores
    var calendario by remember { mutableStateOf<String?>(null) }
    ModalBottomSheet(alCerrar, sheetState = rememberModalBottomSheetState(true), containerColor = c.superficie) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).navigationBarsPadding().padding(bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            TituloSeccion("Filtros")
            Rotulo("Fechas")
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                BotonSecundario(e.desde?.let { "Desde ${Fechas.chilena(it)}" } ?: "Desde", { calendario = "desde" }, Modifier.weight(1f), icono = Iconos.Calendario)
                BotonSecundario(e.hasta?.let { "Hasta ${Fechas.chilena(it)}" } ?: "Hasta", { calendario = "hasta" }, Modifier.weight(1f), icono = Iconos.Calendario)
            }
            if (e.desde != null && e.hasta != null && e.desde > e.hasta) Aviso("La fecha «Desde» es posterior a «Hasta»: corrige el rango para ver resultados.", tono = TonoAviso.PELIGRO)
            if (e.desde != null || e.hasta != null) BotonTexto("Quitar fechas", { vm.cambiar { it.copy(desde = null, hasta = null) } })
            // Un valor por filtro, como los select de la web: tocar el elegido vuelve a «Todos».
            Rotulo("Seguimiento")
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                ChipFiltro("Todos", e.comercial.isEmpty(), { vm.cambiar { it.copy(comercial = emptySet()) } })
                etiquetaComercial.forEach { (estado, nombre) ->
                    val clave = estado.name.lowercase()
                    ChipFiltro(nombre, clave in e.comercial, { vm.cambiar { it.copy(comercial = if (clave in it.comercial) emptySet() else setOf(clave)) } })
                }
            }
            Rotulo("Operación")
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                ChipFiltro("Todas", e.operativo.isEmpty(), { vm.cambiar { it.copy(operativo = emptySet()) } })
                etiquetaOperativo.forEach { (estado, nombre) ->
                    val clave = estado.clave
                    ChipFiltro(nombre, clave in e.operativo, { vm.cambiar { it.copy(operativo = if (clave in it.operativo) emptySet() else setOf(clave)) } })
                }
            }
            // Una vendedora guardada en el filtro sigue elegible aunque la lista aún no llegue.
            Rotulo("Vendedora")
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                ChipFiltro("Todas", e.vendedora == null, { vm.cambiar { it.copy(vendedora = null) } })
                (listOfNotNull(e.vendedora) + e.vendedoras).distinct().forEach { v ->
                    ChipFiltro(v, e.vendedora == v, { vm.cambiar { it.copy(vendedora = if (it.vendedora == v) null else v) } })
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                BotonSecundario("Limpiar filtros", { vm.limpiar(); alCerrar() }, Modifier.weight(1f))
                BotonPrincipal("Ver ${plural(e.total, "resultado")}", alCerrar, Modifier.weight(1f))
            }
        }
    }
    calendario?.let { cual ->
        // Como los min y max de la web: «Desde» no pasa de «Hasta» y «Hasta» no baja de «Desde».
        val hoy = Fechas.hoy()
        val (actual, min, max) = if (cual == "desde") Triple(e.desde ?: e.hasta?.let { minOf(it, hoy) } ?: hoy, null, e.hasta ?: "2100-12-31")
        else Triple(e.hasta ?: e.desde?.let { maxOf(it, hoy) } ?: hoy, e.desde, "2100-12-31")
        SelectorFecha(actual, min, max, { calendario = null }) { f ->
            vm.cambiar { if (cual == "desde") it.copy(desde = f) else it.copy(hasta = f) }
            calendario = null
        }
    }
}

/** Vacío del listado con el texto de la web y, si hay filtros, «Limpiar filtros». */
@Composable
private fun Vacio(texto: String, accion: (@Composable () -> Unit)? = null) {
    Column(Modifier.fillMaxWidth().padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Text(texto, style = MaterialTheme.typography.bodyMedium, color = Neltume.colores.apagado, textAlign = TextAlign.Center)
        accion?.invoke()
    }
}
