package cl.puertasneltume.cotizador.clientes

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import cl.puertasneltume.cotizador.comun.LocalAvisos
import cl.puertasneltume.cotizador.comun.LocalContenedor
import cl.puertasneltume.cotizador.comun.LocalNavegador
import cl.puertasneltume.cotizador.navegacion.Seccion
import cl.puertasneltume.cotizador.cotizar.DialogoConfirmacion
import cl.puertasneltume.cotizador.diseno.Aviso
import cl.puertasneltume.cotizador.diseno.BotonPrincipal
import cl.puertasneltume.cotizador.diseno.BotonSecundario
import cl.puertasneltume.cotizador.diseno.BotonTexto
import cl.puertasneltume.cotizador.diseno.Campo
import cl.puertasneltume.cotizador.diseno.Divisor
import cl.puertasneltume.cotizador.diseno.BotonIcono
import cl.puertasneltume.cotizador.diseno.Iconos
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.diseno.Pildora
import cl.puertasneltume.cotizador.diseno.PildoraEstado
import cl.puertasneltume.cotizador.diseno.Tarjeta
import cl.puertasneltume.cotizador.diseno.TituloPantalla
import cl.puertasneltume.cotizador.diseno.TonoAviso
import cl.puertasneltume.cotizador.nucleo.api.FalloApi
import cl.puertasneltume.cotizador.nucleo.modelo.ClienteDirectorio
import cl.puertasneltume.cotizador.nucleo.reglas.Fechas
import cl.puertasneltume.cotizador.nucleo.reglas.SIN_CLIENTE
import cl.puertasneltume.cotizador.nucleo.reglas.etiquetaDocumentoFacturacion
import cl.puertasneltume.cotizador.nucleo.reglas.numeroCotizacion
import cl.puertasneltume.cotizador.nucleo.reglas.pesos
import cl.puertasneltume.cotizador.nucleo.reglas.plural
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** Clientes: los frecuentes y los que solo aparecen en cotizaciones, con sus cotizaciones recientes (pantalla-clientes.tsx). */
@Composable
fun PantallaClientes() {
    val c = Neltume.colores
    val contenedor = LocalContenedor.current
    val api = contenedor.api
    val navegador = LocalNavegador.current
    val avisos = LocalAvisos.current
    val admin = contenedor.sesion.esAdmin
    val alcance = rememberCoroutineScope()
    var q by rememberSaveable { mutableStateOf("") }
    var pagina by remember { mutableIntStateOf(1) }
    var clientes by remember { mutableStateOf<List<ClienteDirectorio>?>(null) }
    var total by remember { mutableIntStateOf(0) }
    var error by remember { mutableStateOf<String?>(null) }
    var recarga by remember { mutableIntStateOf(0) }
    var modo by remember { mutableStateOf<ModoCliente?>(null) }
    var eliminar by remember { mutableStateOf<ClienteDirectorio?>(null) }
    var eliminando by remember { mutableStateOf<String?>(null) }
    var abierto by rememberSaveable { mutableStateOf<String?>(null) }
    var primera by remember { mutableStateOf(true) }
    val termino = q.trim()
    val lista = rememberLazyListState()
    val cerca by remember { derivedStateOf { (lista.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0) >= lista.layoutInfo.totalItemsCount - 4 } }

    // La primera carga es inmediata; mientras se escribe, se espera 300 ms como en la web.
    LaunchedEffect(termino, pagina, recarga) {
        if (pagina == 1 && !primera) delay(300)
        primera = false
        try {
            val d = api.directorioClientes(termino, pagina)
            clientes = if (pagina == 1) d.clientes else clientes.orEmpty() + d.clientes
            total = d.total
            error = null
        } catch (e: FalloApi) {
            error = e.message
        }
    }
    LaunchedEffect(cerca) { if (cerca && (clientes?.size ?: 0) < total) pagina++ }
    fun releer() {
        pagina = 1
        recarga++
    }

    Column(Modifier.fillMaxSize().background(c.papel)) {
        Column(Modifier.windowInsetsPadding(WindowInsets.statusBars).padding(horizontal = 16.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            // Clientes ya no está en la barra: se abre desde Historial o desde la cotización y vuelve a donde estaba.
            BotonIcono(Iconos.Izquierda, "Volver", { navegador.volver() }, tono = c.tinta)
            TituloPantalla("Clientes", subtitulo = clientes?.let { plural(total, "cliente") }) {
                BotonPrincipal("Nuevo cliente", { modo = ModoCliente.Nuevo() }, icono = Iconos.Mas)
            }
            Campo(q, { q = it; pagina = 1 }, "Buscar por nombre o RUT", icono = Iconos.Buscar, largoMaximo = 100)
            error?.let { Aviso(it, tono = TonoAviso.PELIGRO) { BotonTexto("Reintentar", ::releer) } }
        }
        when {
            clientes == null -> if (error == null) Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = c.verde) }
            clientes!!.isEmpty() -> Text(
                if (termino.isNotEmpty()) "Ningún cliente coincide con la búsqueda."
                else "Agrega clientes frecuentes con «Nuevo cliente» o prepara cotizaciones para verlos aquí.",
                style = MaterialTheme.typography.bodyMedium,
                color = c.apagado,
                textAlign = TextAlign.Center,
                modifier = Modifier.fillMaxWidth().padding(24.dp),
            )
            else -> LazyColumn(state = lista, contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                items(clientes!!, key = { it.id ?: "${it.rut}|${it.nombre}" }) { cl ->
                    val clave = cl.id ?: "${cl.rut}|${cl.nombre}"
                    FilaCliente(
                        cl,
                        abierto = abierto == clave,
                        alternar = { abierto = if (abierto == clave) null else clave },
                        admin = admin,
                        ocupado = eliminando != null && eliminando == cl.id,
                        abrirCotizacion = { navegador.abrirCotizacion(it) },
                        irAlHistorial = { navegador.ir(Seccion.HISTORIAL) },
                        editar = { modo = if (cl.registrado) ModoCliente.Editar(cl.comoRegistrado()) else ModoCliente.Nuevo(cl) },
                        eliminar = { eliminar = cl },
                    )
                }
            }
        }
    }
    modo?.let { m ->
        HojaCliente(m, alCerrar = { modo = null }, alAbrirExistente = { modo = ModoCliente.Editar(it) }) { guardado, editado ->
            modo = null
            error = null
            val nombre = guardado?.nombre ?: ""
            avisos.mostrar(if (editado) "Cambios guardados en «$nombre»." else "Cliente frecuente «$nombre» guardado.")
            releer()
        }
    }
    eliminar?.let { cl ->
        val titulo = cl.nombre?.takeIf { it.isNotEmpty() } ?: SIN_CLIENTE
        DialogoConfirmacion(
            "¿Eliminar a «$titulo»?",
            "Dejará de aparecer en el registro de clientes frecuentes. Las cotizaciones existentes y sus PDF no se borran ni cambian.",
            "Eliminar cliente",
            peligro = true,
        ) { ok ->
            eliminar = null
            val id = cl.id
            if (ok && admin && cl.registrado && id != null && eliminando == null) alcance.launch {
                eliminando = id
                error = null
                try {
                    // Como la web: sin `actualizado` se envía igual y el servidor no compara la versión.
                    api.enviarJson("api/clientes", buildJsonObject {
                        put("id", id)
                        cl.actualizado?.let { put("actualizado", it) }
                    }, metodo = "DELETE")
                    avisos.mostrar("Cliente «$titulo» eliminado del registro.")
                    releer()
                } catch (e: FalloApi) {
                    error = e.message
                } finally {
                    eliminando = null
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun FilaCliente(
    cl: ClienteDirectorio,
    abierto: Boolean,
    alternar: () -> Unit,
    admin: Boolean,
    ocupado: Boolean,
    abrirCotizacion: (String) -> Unit,
    irAlHistorial: () -> Unit,
    editar: () -> Unit,
    eliminar: () -> Unit,
) {
    val c = Neltume.colores
    // El documento habitual solo existe en la ficha de un cliente registrado (cliente-fila.tsx).
    val docHabitual = if (cl.registrado) etiquetaDocumentoFacturacion(null, cl.documentoHabitual, null, cl.receptorFacturacion) else null
    Tarjeta(alternar) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(cl.nombre?.takeIf { it.isNotBlank() } ?: SIN_CLIENTE, style = MaterialTheme.typography.titleMedium, color = c.tinta, modifier = Modifier.weight(1f, fill = false))
                    Spacer(Modifier.width(8.dp))
                    Pildora(if (cl.registrado) "Frecuente" else "Solo en cotizaciones", if (cl.registrado) c.verdeVelo else c.tonal, if (cl.registrado) c.verde else c.tintaSuave)
                }
                Text(listOfNotNull(cl.rut, cl.comuna, cl.telefono).filter { it.isNotBlank() }.joinToString(" · ").ifEmpty { "Sin RUT ni comuna" }, style = MaterialTheme.typography.bodySmall, color = c.apagado)
            }
            Column(horizontalAlignment = Alignment.End) {
                Text(plural(cl.cantidad, "cotización", "cotizaciones"), style = MaterialTheme.typography.labelMedium, color = c.tintaSuave)
                cl.cotizaciones.firstOrNull()?.let { Text("Última: ${Fechas.corta(it.actualizada)}", style = MaterialTheme.typography.labelSmall, color = c.apagado) }
            }
        }
        AnimatedVisibility(abierto) {
            Column(Modifier.padding(top = 12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Divisor()
                listOfNotNull(cl.giro, cl.direccion, cl.correo).filter { it.isNotBlank() }.joinToString(" · ").takeIf { it.isNotEmpty() }?.let {
                    Text(it, style = MaterialTheme.typography.bodySmall, color = c.apagado)
                }
                docHabitual?.let { Text("Documento habitual: $it", style = MaterialTheme.typography.bodySmall, color = c.tinta) }
                cl.notas?.takeIf { it.isNotBlank() }?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = c.tinta) }
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (cl.registrado) {
                        BotonSecundario("Editar", editar, icono = Iconos.Lapiz, habilitado = !ocupado)
                        if (admin) BotonTexto(if (ocupado) "Eliminando…" else "Eliminar cliente", eliminar, peligro = true, icono = Iconos.Basura, habilitado = !ocupado)
                    } else BotonSecundario("Guardar como cliente", editar, icono = Iconos.Mas)
                }
                if (cl.cotizaciones.isEmpty()) Text("Sin cotizaciones todavía.", style = MaterialTheme.typography.bodySmall, color = c.apagado)
                cl.cotizaciones.forEach { q ->
                    Row(
                        Modifier.fillMaxWidth().clickable { abrirCotizacion(q.id) }.padding(vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(numeroCotizacion(q.numero), style = MaterialTheme.typography.titleSmall, color = c.verde)
                        Spacer(Modifier.width(8.dp))
                        PildoraEstado(q.estado)
                        Spacer(Modifier.width(8.dp))
                        Text(q.proyecto?.takeIf { it.isNotBlank() } ?: Fechas.corta(q.actualizada), style = MaterialTheme.typography.bodySmall, color = c.apagado, modifier = Modifier.weight(1f))
                        Text(pesos(q.total), style = MaterialTheme.typography.bodySmall, color = c.tinta)
                    }
                }
                if (cl.cantidad > cl.cotizaciones.size) {
                    Text("Se muestran las ${cl.cotizaciones.size} más recientes. Las demás se buscan en el Historial.", style = MaterialTheme.typography.bodySmall, color = c.apagado)
                    BotonTexto("Historial", irAlHistorial, icono = Iconos.Historial)
                }
            }
        }
    }
}
