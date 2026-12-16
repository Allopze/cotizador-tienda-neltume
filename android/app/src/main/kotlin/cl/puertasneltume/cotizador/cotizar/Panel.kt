package cl.puertasneltume.cotizador.cotizar

import androidx.compose.animation.core.animateDpAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import cl.puertasneltume.cotizador.comun.LocalContenedor
import cl.puertasneltume.cotizador.cotizar.panel.BarraTotal
import cl.puertasneltume.cotizador.cotizar.panel.Documentos
import cl.puertasneltume.cotizador.cotizar.panel.EstadoPanel
import cl.puertasneltume.cotizador.cotizar.panel.IndicacionFlete
import cl.puertasneltume.cotizador.cotizar.panel.LineaFlete
import cl.puertasneltume.cotizador.cotizar.panel.LocalEstadoPanel
import cl.puertasneltume.cotizador.cotizar.panel.Totales
import cl.puertasneltume.cotizador.cotizar.panel.recordarEstadoPanel
import cl.puertasneltume.cotizador.cotizar.panel.textoAvisoRevision
import cl.puertasneltume.cotizador.diseno.Aviso
import cl.puertasneltume.cotizador.diseno.BotonIcono
import cl.puertasneltume.cotizador.diseno.BotonPrincipal
import cl.puertasneltume.cotizador.diseno.BotonSecundario
import cl.puertasneltume.cotizador.diseno.BotonTexto
import cl.puertasneltume.cotizador.diseno.EstadoVacio
import cl.puertasneltume.cotizador.diseno.Hoja
import cl.puertasneltume.cotizador.diseno.Iconos
import cl.puertasneltume.cotizador.diseno.LineaPasos
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.diseno.Radios
import cl.puertasneltume.cotizador.diseno.ReglaCarpintero
import cl.puertasneltume.cotizador.diseno.Rotulo
import cl.puertasneltume.cotizador.diseno.TonoAviso
import cl.puertasneltume.cotizador.diseno.TotalAnimado
import cl.puertasneltume.cotizador.nucleo.modelo.Cotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.EstadoCotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.Separador
import cl.puertasneltume.cotizador.nucleo.reglas.FilaDetalle
import cl.puertasneltume.cotizador.nucleo.reglas.MAX_SEPARADORES
import cl.puertasneltume.cotizador.nucleo.reglas.filasDetalle
import cl.puertasneltume.cotizador.nucleo.reglas.normalizarSeparadores
import cl.puertasneltume.cotizador.nucleo.reglas.separadoresDesdeFilas
import cl.puertasneltume.cotizador.nucleo.reglas.Fechas
import cl.puertasneltume.cotizador.nucleo.reglas.autoria
import cl.puertasneltume.cotizador.nucleo.reglas.avancePedido
import cl.puertasneltume.cotizador.nucleo.reglas.dimensionesEnMilimetros
import cl.puertasneltume.cotizador.nucleo.reglas.esEditable
import cl.puertasneltume.cotizador.nucleo.reglas.itemCorregible
import cl.puertasneltume.cotizador.nucleo.reglas.numeroCotizacion
import cl.puertasneltume.cotizador.nucleo.reglas.pedidoGenerado
import cl.puertasneltume.cotizador.nucleo.reglas.plural
import cl.puertasneltume.cotizador.nucleo.reglas.validez
import cl.puertasneltume.cotizador.nucleo.reglas.vencida
import kotlinx.coroutines.launch
import sh.calvin.reorderable.ReorderableItem
import sh.calvin.reorderable.rememberReorderableLazyListState

/** La cotización: encabezado, seguimiento, productos, secciones y totales, con la barra del total abajo. */
@Composable
fun PanelCotizacion(vm: CotizadorViewModel, e: EstadoCotizador, admin: Boolean, acciones: AccionesCotizar, panel: EstadoPanel = recordarEstadoPanel()) {
    val c = Neltume.colores
    val q = e.cotizacion
    if (q == null) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
            EstadoVacio(
                Iconos.Cotizar,
                "Todavía no hay productos",
                "Escribe el pedido en «Pedido» o agrega productos del catálogo sin usar el asistente.",
            ) { BotonPrincipal("Agregar producto del catálogo", acciones.agregarProducto, icono = Iconos.Mas, habilitado = !e.ocupado) }
        }
        return
    }
    val contenedor = LocalContenedor.current
    val ocultarCostos by contenedor.preferencias.modoCliente.collectAsState(false)
    val alcance = rememberCoroutineScope()
    // `admiteCambios` de la web: el estado vive en `panel` para que el menú y la barra del total lo compartan.
    val editable = panel.admiteCambios(q)
    val conProductos = q.solicitudes.isNotEmpty()
    val pedido = pedidoGenerado(q)
    var detalle by remember { mutableStateOf<Int?>(null) }
    var referencias by remember { mutableStateOf<Int?>(null) }
    val haptico = LocalHapticFeedback.current

    val items = remember(q) { vistaItems(q) }
    // Productos y separadores (títulos, espacios y líneas) intercalados, en el orden del documento.
    val filas = remember(q) { filasPanel(q, items) }
    var orden by remember(q) { mutableStateOf(filas) }
    val separadores = remember(q) { normalizarSeparadores(q.separadores, q.solicitudes.size) }
    var nuevoSeparador by remember { mutableStateOf<Int?>(null) }
    /** Se abrió desde «Separador debajo» de un producto: va pegado a él. */
    var separadorDebajo by remember { mutableStateOf(false) }
    var tituloEnEdicion by remember { mutableStateOf<Separador?>(null) }
    val lista = rememberLazyListState()
    val reordenable = rememberReorderableLazyListState(lista) { desde, hasta ->
        val i = orden.indexOfFirst { it.clave == desde.key }
        val j = orden.indexOfFirst { it.clave == hasta.key }
        if (i >= 0 && j >= 0) orden = orden.toMutableList().apply { add(j, removeAt(i)) }
        haptico.performHapticFeedback(HapticFeedbackType.SegmentFrequentTick)
    }
    val conDocumentos = q.pdf != null || q.notas.isNotEmpty()
    // «Ir a Despacho» (`panel.pedirDespacho()`): baja a las secciones, después de las que solo van Totales y Documentos.
    LaunchedEffect(panel.pedidoDespacho) {
        if (panel.pedidoDespacho > 0) lista.animateScrollToItem((lista.layoutInfo.totalItemsCount - 2 - if (conDocumentos) 1 else 0).coerceAtLeast(0))
    }
    // La copia recién duplicada queda abierta, como en la web.
    LaunchedEffect(panel.abrirItem) { panel.abrirItem?.let { detalle = it; panel.abrirItem = null } }

    CompositionLocalProvider(LocalEstadoPanel provides panel) { Column(Modifier.fillMaxSize()) {
        LazyColumn(
            Modifier.weight(1f).fillMaxWidth(),
            state = lista,
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            item(key = "encabezado") { Encabezado(q) }
            if (q.estado == EstadoCotizacion.EMITIDA && esEditable(q)) item(key = "modificar") {
                val modificando = panel.puedeModificar(q)
                Aviso(textoAvisoRevision(modificando), tono = if (modificando) TonoAviso.ATENCION else TonoAviso.INFO) {
                    BotonTexto(if (modificando) "Terminar" else "Modificar", { panel.alternarModificar(q) }, icono = if (modificando) Iconos.Check else Iconos.Lapiz, habilitado = !e.ocupado)
                }
            }
            if (q.numero != null && (q.estado == EstadoCotizacion.APROBADA || q.estado == EstadoCotizacion.EMITIDA))
                item(key = "seguimiento") { SeccionSeguimiento(vm, q, e.ocupado, irADespacho = { panel.pedirDespacho() }) }
            item(key = "productos") {
                CabeceraProductos(
                    q, editable, ocultarCostos, e,
                    agregar = acciones.agregarProducto,
                    agregarFlete = if (conProductos && !panel.conFlete(q)) ({ panel.agregandoFlete = q.id }) else null,
                    agregarSeparador = if (conProductos && separadores.size < MAX_SEPARADORES) ({ separadorDebajo = false; nuevoSeparador = q.solicitudes.size }) else null,
                    alternarCostos = { alcance.launch { contenedor.preferencias.guardarModoCliente(!ocultarCostos) } },
                    vm = vm,
                )
            }
            if (pedido) item(key = "corregir") {
                Aviso("Con la nota de pedido generada, «Corregir pedido» cambia solo los ítems cuya fábrica no empezó a producirlos: cantidad, medidas, hoja o vano, descripción y nota.", tono = TonoAviso.INFO)
            }
            items(orden, key = { it.clave }) { fila ->
                ReorderableItem(reordenable, key = fila.clave) { arrastrando ->
                    val sombra by animateDpAsState(if (arrastrando) 8.dp else 0.dp, label = "sombra")
                    // Lugar en el detalle guardado: las flechas se habilitan con la fila de arriba o de abajo.
                    val k = filas.indexOfFirst { it.clave == fila.clave }
                    if (fila is FilaPanel.Sep) Box(Modifier.shadow(sombra, Radios.xl).background(Neltume.colores.papel)) {
                        FilaSeparador(
                            fila.s,
                            editable = editable,
                            ocupado = e.ocupado,
                            puedeSubir = k > 0,
                            puedeBajar = k in 0 until filas.size - 1,
                            agarre = Modifier.draggableHandle(
                                enabled = editable && !e.ocupado,
                                onDragStarted = { haptico.performHapticFeedback(HapticFeedbackType.GestureThresholdActivate) },
                                onDragStopped = {
                                    val nuevos = separadoresDe(orden)
                                    if (nuevos != separadores) vm.guardarSeparadores(nuevos)
                                    haptico.performHapticFeedback(HapticFeedbackType.GestureEnd)
                                },
                            ),
                            mover = { arriba -> vm.moverSeparador(fila.s.id, arriba) },
                            editarTitulo = { tituloEnEdicion = fila.s },
                            quitar = { vm.quitarSeparador(fila.s.id) },
                        )
                    }
                    if (fila is FilaPanel.Producto) Box(Modifier.shadow(sombra, Radios.xl)) {
                        val v = fila.v
                        TarjetaItem(
                            q = q,
                            v = v,
                            editable = editable,
                            corregible = itemCorregible(q, v.indice),
                            ocultarCostos = ocultarCostos,
                            resaltado = e.cambio?.takeIf { it.id == q.id && v.indice in it.indices }?.marca,
                            ocupado = e.ocupado,
                            vm = vm,
                            abrirDetalle = { detalle = v.indice },
                            abrirReferencias = { referencias = v.indice },
                            agarre = Modifier.draggableHandle(
                                enabled = editable && !e.ocupado,
                                onDragStarted = { haptico.performHapticFeedback(HapticFeedbackType.GestureThresholdActivate) },
                                onDragStopped = {
                                    // El lugar entre los productos y, si se cruzó un separador, cómo quedan todos.
                                    val hasta = orden.filterIsInstance<FilaPanel.Producto>().indexOfFirst { it.clave == v.clave }
                                    val nuevos = separadoresDe(orden)
                                    if (hasta >= 0 && (hasta != v.indice || nuevos != separadores))
                                        vm.reordenar(v.indice, hasta, if (separadores.isEmpty()) null else nuevos)
                                    haptico.performHapticFeedback(HapticFeedbackType.GestureEnd)
                                },
                            ),
                            puedeSubir = k > 0,
                            puedeBajar = k in 0 until filas.size - 1,
                            agregarSeparadorDebajo = if (separadores.size < MAX_SEPARADORES) ({ separadorDebajo = true; nuevoSeparador = v.indice + 1 }) else null,
                        )
                    }
                }
            }
            if (conProductos && panel.conFlete(q)) item(key = "flete") { LineaFlete(q, editable, e.ocupado, vm, panel) }
            else if (conProductos && q.estado == EstadoCotizacion.EMITIDA && !editable)
                item(key = "flete") { IndicacionFlete(e.ocupado) { panel.modificarConFlete(q) } }
            item(key = "secciones") { Secciones(q, editable, ocultarCostos, e, vm, panel.pedidoDespacho) }
            item(key = "totales") { Totales(q, editable, e, vm) }
            if (conDocumentos) item(key = "documentos") { Documentos(q, admin, e.ocupado, vm, acciones) }
        }
        BarraTotal(q, e, admin, panel, vm, irASeguimiento = { alcance.launch { lista.animateScrollToItem(1) } }) { indice ->
            alcance.launch {
                // Los separadores que hay antes del ítem también ocupan filas en la lista.
                val posicion = 4 + filas.indexOfFirst { it is FilaPanel.Producto && it.v.indice == indice }.coerceAtLeast(indice)
                lista.animateScrollToItem(posicion.coerceAtMost(lista.layoutInfo.totalItemsCount - 1))
            }
        }
    } }
    detalle?.let { i ->
        val v = vistaItems(q).getOrNull(i)
        if (v != null) HojaDetalleItem(q, v, editable, itemCorregible(q, i), ocultarCostos, vm) { detalle = null } else detalle = null
    }
    referencias?.let { i ->
        val v = vistaItems(q).getOrNull(i)
        if (v != null) HojaReferencias(q, v, editable || itemCorregible(q, i), vm) { referencias = null } else referencias = null
    }
    nuevoSeparador?.let { p ->
        HojaSeparador(items.map { nombreItem(it, q) }, p) { pedido ->
            nuevoSeparador = null
            pedido?.let { vm.agregarSeparador(it.tipo, it.texto, it.posicion, alInicio = separadorDebajo) }
        }
    }
    tituloEnEdicion?.let { s ->
        HojaSeparador(items.map { nombreItem(it, q) }, s.posicion, titulo = s) { pedido ->
            tituloEnEdicion = null
            pedido?.texto?.let { vm.corregirTitulo(s.id, it) }
        }
    }
}

/** Fila de la lista de productos: un ítem o un separador, con su clave para la lista y el arrastre. */
sealed interface FilaPanel {
    val clave: String

    data class Producto(val v: VistaItem) : FilaPanel {
        override val clave: String get() = v.clave
    }

    data class Sep(val s: Separador) : FilaPanel {
        override val clave: String get() = "sep-${s.id}"
    }
}

private fun filasPanel(q: Cotizacion, items: List<VistaItem>): List<FilaPanel> =
    filasDetalle(q.solicitudes.size, q.separadores).map {
        when (it) {
            is FilaDetalle.Item -> FilaPanel.Producto(items[it.indice])
            is FilaDetalle.Sep -> FilaPanel.Sep(it.separador)
        }
    }

/** Los separadores con su lugar según el orden de la lista (tras arrastrar), contando los productos que quedan arriba. */
private fun separadoresDe(orden: List<FilaPanel>): List<Separador> = separadoresDesdeFilas(
    orden.map {
        when (it) {
            is FilaPanel.Producto -> FilaDetalle.Item(it.v.indice)
            is FilaPanel.Sep -> FilaDetalle.Sep(it.s)
        }
    },
)

@Composable
private fun Encabezado(q: Cotizacion) {
    val c = Neltume.colores
    Column(Modifier.fillMaxWidth().padding(top = 8.dp)) {
        Text(numeroCotizacion(q.numero), style = MaterialTheme.typography.headlineLarge, color = c.tinta, modifier = Modifier.semantics { heading() })
        val autor = autoria(q.creadaPor, q.emitidaPor, q.aprobadaPor, q.anuladaPor)
        val fecha = (q.fechaEmision ?: q.creada).takeIf { it.isNotEmpty() }?.let { Fechas.larga(it) }
        Text(listOfNotNull(autor.ifEmpty { null }, fecha).joinToString(" · "), style = MaterialTheme.typography.bodySmall, color = c.apagado)
        if (q.estado == EstadoCotizacion.EMITIDA || q.estado == EstadoCotizacion.BORRADOR)
            Text(validez(q), style = MaterialTheme.typography.bodySmall, color = if (vencida(q)) c.peligro else c.apagado)
        q.origen?.let { Text("Revisión de la N° $it", style = MaterialTheme.typography.bodySmall, color = c.calidoTexto) }
        if (q.estado == EstadoCotizacion.REEMPLAZADA && q.reemplazadaPor != null)
            Text("Reemplazada por la N° ${q.reemplazadaPor}", style = MaterialTheme.typography.bodySmall, color = c.calidoTexto)
        if (q.estado == EstadoCotizacion.ANULADA) Text(
            "Anulada${q.fechaAnulacion?.let { " el ${Fechas.larga(it)}" } ?: ""}${q.motivoAnulacion?.let { ": $it" } ?: ""}",
            style = MaterialTheme.typography.bodySmall,
            color = c.peligro,
        )
        if (vencida(q)) Aviso("Venció el ${Fechas.larga(q.vence!!)}. Se puede aprobar igual, confirmándolo.", Modifier.padding(top = 8.dp), TonoAviso.ATENCION)
        Spacer(Modifier.height(12.dp))
        ReglaCarpintero()
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun CabeceraProductos(
    q: Cotizacion,
    editable: Boolean,
    ocultarCostos: Boolean,
    e: EstadoCotizador,
    agregar: () -> Unit,
    agregarFlete: (() -> Unit)?,
    agregarSeparador: (() -> Unit)?,
    alternarCostos: () -> Unit,
    vm: CotizadorViewModel,
) {
    val c = Neltume.colores
    Column(Modifier.fillMaxWidth().padding(top = 4.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("Productos", style = MaterialTheme.typography.headlineSmall, color = c.tinta, modifier = Modifier.semantics { heading() })
                Text(
                    plural(q.solicitudes.size, "ítem") + if (q.incompletos.isNotEmpty()) " · ${plural(q.incompletos.size, "pendiente")}" else "",
                    style = MaterialTheme.typography.bodySmall,
                    color = if (q.incompletos.isNotEmpty()) c.pendiente else c.apagado,
                )
            }
            if (editable) {
                BotonIcono(Iconos.Deshacer, "Deshacer", vm::deshacer, habilitado = e.puedeDeshacer && !e.ocupado)
                BotonIcono(Iconos.Rehacer, "Rehacer", vm::rehacer, habilitado = e.puedeRehacer && !e.ocupado)
            }
            BotonIcono(if (ocultarCostos) Iconos.OjoTachado else Iconos.Ojo, if (ocultarCostos) "Mostrar costos" else "Ocultar costos", alternarCostos)
        }
        // Las mismas acciones que «+ Producto», «+ Separador» y «+ Agregar flete» de la cabecera de Productos en la web.
        if (editable) FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            BotonSecundario("Producto", agregar, icono = Iconos.Mas, habilitado = !e.ocupado)
            agregarSeparador?.let { BotonSecundario("Separador", it, icono = Iconos.Lista, habilitado = !e.ocupado) }
            agregarFlete?.let { BotonSecundario("Agregar flete", it, icono = Iconos.Camion, habilitado = !e.ocupado) }
        }
    }
}

/** Sección plegable de la cotización: título, resumen y contenido al abrirla. */
@Composable
fun SeccionPlegable(
    titulo: String,
    resumen: String,
    icono: androidx.compose.ui.graphics.vector.ImageVector,
    modifier: Modifier = Modifier,
    abiertaInicial: Boolean = false,
    /** Cada valor nuevo (mayor que 0) la abre: «ir a Despacho» desde el seguimiento. */
    pedidoAbrir: Int = 0,
    contenido: @Composable () -> Unit,
) {
    val c = Neltume.colores
    var abierta by rememberSaveable(titulo) { mutableStateOf(abiertaInicial) }
    LaunchedEffect(pedidoAbrir) { if (pedidoAbrir > 0) abierta = true }
    Column(modifier.fillMaxWidth().clip(Radios.xl).background(c.superficie).border(1.dp, c.linea, Radios.xl)) {
        Row(
            Modifier.fillMaxWidth().clickable { abierta = !abierta }.padding(horizontal = 16.dp, vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(Modifier.size(34.dp).clip(Radios.md).background(c.verdePalido), contentAlignment = Alignment.Center) {
                Icon(icono, null, tint = c.verde, modifier = Modifier.size(18.dp))
            }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(titulo, style = MaterialTheme.typography.titleSmall, color = c.tinta)
                if (resumen.isNotEmpty()) Text(resumen, style = MaterialTheme.typography.bodySmall, color = c.apagado, maxLines = 2)
            }
            Icon(if (abierta) Iconos.Arriba else Iconos.Abajo, if (abierta) "Cerrar $titulo" else "Abrir $titulo", tint = c.apagado)
        }
        androidx.compose.animation.AnimatedVisibility(abierta) {
            Column(Modifier.padding(start = 16.dp, end = 16.dp, bottom = 16.dp)) { contenido() }
        }
    }
}

@Composable
fun LineaPasosCotizacion(q: Cotizacion) {
    val a = avancePedido(q)
    LineaPasos(a.hechos, a.actual)
}
