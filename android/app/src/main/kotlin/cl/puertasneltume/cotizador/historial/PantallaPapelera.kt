package cl.puertasneltume.cotizador.historial

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import cl.puertasneltume.cotizador.comun.LocalContenedor
import cl.puertasneltume.cotizador.comun.LocalNavegador
import cl.puertasneltume.cotizador.comun.MarcoPantalla
import cl.puertasneltume.cotizador.diseno.Aviso
import cl.puertasneltume.cotizador.diseno.BotonSecundario
import cl.puertasneltume.cotizador.diseno.BotonTexto
import cl.puertasneltume.cotizador.diseno.Campo
import cl.puertasneltume.cotizador.diseno.Iconos
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.diseno.PildoraEstado
import cl.puertasneltume.cotizador.diseno.Tarjeta
import cl.puertasneltume.cotizador.diseno.TonoAviso
import cl.puertasneltume.cotizador.nucleo.api.Acciones
import cl.puertasneltume.cotizador.nucleo.api.FalloApi
import cl.puertasneltume.cotizador.nucleo.modelo.BorradorEnPapelera
import cl.puertasneltume.cotizador.nucleo.modelo.EstadoCotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.Papelera
import cl.puertasneltume.cotizador.nucleo.reglas.Fechas
import cl.puertasneltume.cotizador.nucleo.reglas.SIN_CLIENTE
import cl.puertasneltume.cotizador.nucleo.reglas.SIN_NUMERO
import cl.puertasneltume.cotizador.nucleo.reglas.limpiarTermino
import cl.puertasneltume.cotizador.nucleo.reglas.nombreProducto
import cl.puertasneltume.cotizador.nucleo.reglas.pesos
import cl.puertasneltume.cotizador.nucleo.reglas.plural
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** Borrador recién restaurado: el aviso de la web con «Abrirlo» y los avisos del servidor. */
internal data class Restaurado(val id: String, val cliente: String, val avisos: List<String>)

/** Papelera: borradores eliminados, con búsqueda en el servidor; se restauran tal como estaban (`Papelera` de historial.tsx). */
@Composable
fun PantallaPapelera() {
    val api = LocalContenedor.current.api
    val navegador = LocalNavegador.current
    val alcance = rememberCoroutineScope()
    var q by remember { mutableStateOf("") }
    var datos by remember { mutableStateOf<Papelera?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var cargandoMas by remember { mutableStateOf(false) }
    var restaurando by remember { mutableStateOf<String?>(null) }
    var restaurado by remember { mutableStateOf<Restaurado?>(null) }
    var releer by remember { mutableIntStateOf(0) }
    var primera by remember { mutableStateOf(true) }
    val termino = limpiarTermino(q)
    // La primera carga es inmediata; mientras se escribe, se espera como en el listado.
    LaunchedEffect(releer, termino) {
        if (!primera) delay(300)
        primera = false
        try {
            datos = api.papelera(termino, 1)
            error = null
        } catch (e: FalloApi) {
            error = e.message
        }
    }
    fun cargarMas() = alcance.launch {
        val d = datos ?: return@launch
        if (cargandoMas) return@launch
        cargandoMas = true
        try {
            val n = api.papelera(termino, d.pagina + 1)
            datos = datos?.let { p -> n.copy(borradores = p.borradores + n.borradores.filter { b -> p.borradores.none { it.id == b.id } }) }
        } catch (e: FalloApi) {
            error = e.message
        } finally {
            cargandoMas = false
        }
    }
    fun restaurar(b: BorradorEnPapelera) = alcance.launch {
        if (restaurando != null) return@launch
        restaurando = b.id
        error = null
        restaurado = null
        try {
            val r = api.accion(Acciones.simple("restaurar_borrador", b.id, b.actualizada))
            datos = datos?.let { d -> d.copy(total = d.total - 1, borradores = d.borradores.filter { it.id != b.id }) }
            restaurado = Restaurado(r.cotizacion.id, b.cliente.nombre?.takeIf { it.isNotBlank() } ?: SIN_CLIENTE, r.avisos)
        } catch (e: FalloApi) {
            error = e.message
            // Otra persona ya lo restauró o lo volvió a eliminar: la papelera se relee.
            if (e.codigo == "no_encontrada" || e.codigo == "version_obsoleta") releer++
        } finally {
            restaurando = null
        }
    }
    MarcoPantalla("Papelera", alVolver = { navegador.volver() }) {
        ContenidoPapelera(
            q, { q = it }, termino.isNotEmpty(), datos, error, restaurando, restaurado, cargandoMas,
            reintentar = { releer++ },
            abrir = { navegador.abrirCotizacion(it) },
            restaurar = { restaurar(it) },
            cargarMas = { cargarMas() },
        )
    }
}

/** La papelera sin estado propio: textos y orden de historial.tsx. */
@Composable
internal fun ContenidoPapelera(
    q: String,
    alBuscar: (String) -> Unit,
    buscando: Boolean,
    datos: Papelera?,
    error: String?,
    restaurando: String?,
    restaurado: Restaurado?,
    cargandoMas: Boolean,
    reintentar: () -> Unit,
    abrir: (String) -> Unit,
    restaurar: (BorradorEnPapelera) -> Unit,
    cargarMas: () -> Unit,
) {
    val c = Neltume.colores
    Column(Modifier.fillMaxSize()) {
        Column(Modifier.padding(horizontal = 16.dp)) {
            Campo(q, alBuscar, "Buscar cliente o producto en la papelera", Modifier.padding(bottom = 10.dp), icono = Iconos.Buscar, largoMaximo = 200)
            datos?.let {
                Text(
                    "Los borradores eliminados se guardan ${plural(it.plazoDias, "día")} en la papelera; después se borran para siempre y ya no se pueden restaurar.",
                    style = MaterialTheme.typography.bodySmall,
                    color = c.apagado,
                    modifier = Modifier.padding(bottom = 10.dp),
                )
            }
            restaurado?.let { r ->
                Aviso("Borrador de ${r.cliente} restaurado: volvió al historial.", Modifier.padding(bottom = 10.dp), TonoAviso.EXITO) {
                    BotonTexto("Abrirlo", { abrir(r.id) })
                    r.avisos.forEach { Text(it, style = MaterialTheme.typography.bodySmall, color = c.tinta) }
                }
            }
            error?.let { Aviso(it, Modifier.padding(bottom = 10.dp), TonoAviso.PELIGRO) { BotonTexto("Reintentar", reintentar) } }
        }
        val borradores = datos?.borradores.orEmpty()
        when {
            datos == null -> if (error == null) Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = c.verde) }
            borradores.isEmpty() -> Text(
                if (buscando) "Ningún borrador eliminado coincide con la búsqueda."
                else "La papelera está vacía. Aquí quedan los borradores que se eliminan, por si hay que restaurarlos.",
                style = MaterialTheme.typography.bodyMedium,
                color = c.apagado,
                textAlign = TextAlign.Center,
                modifier = Modifier.fillMaxWidth().padding(24.dp),
            )
            else -> LazyColumn(contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                item { Text("Borradores eliminados · ${datos.total}", style = MaterialTheme.typography.titleSmall, color = c.apagado) }
                items(borradores, key = { it.id }) { b -> FilaPapelera(b, restaurando, restaurar) }
                if (borradores.size < datos.total) item {
                    BotonSecundario(
                        if (cargandoMas) "Cargando…" else "Cargar más (${borradores.size} de ${datos.total})",
                        cargarMas,
                        Modifier.fillMaxWidth(),
                        habilitado = !cargandoMas,
                    )
                }
            }
        }
    }
}

@Composable
private fun FilaPapelera(b: BorradorEnPapelera, restaurando: String?, restaurar: (BorradorEnPapelera) -> Unit) {
    val c = Neltume.colores
    val cliente = b.cliente.nombre?.takeIf { it.isNotBlank() } ?: SIN_CLIENTE
    Tarjeta(null) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(SIN_NUMERO, style = MaterialTheme.typography.titleSmall, color = c.apagado)
            Spacer(Modifier.width(8.dp))
            PildoraEstado(EstadoCotizacion.BORRADOR)
            Spacer(Modifier.weight(1f))
            Text(pesos(b.total), style = MaterialTheme.typography.titleSmall, color = c.tinta)
        }
        b.origen?.let { Text("Revisión de N° $it", style = MaterialTheme.typography.labelMedium, color = c.calidoTexto) }
        Text(cliente, style = MaterialTheme.typography.bodyMedium, color = c.tinta)
        Text(
            listOfNotNull(b.cliente.comuna?.takeIf { it.isNotBlank() } ?: "Sin comuna", b.cliente.proyecto?.takeIf { it.isNotBlank() }).joinToString(" · "),
            style = MaterialTheme.typography.bodySmall,
            color = c.apagado,
        )
        if (b.productos.isNotBlank()) Text(nombreProducto(b.productos), style = MaterialTheme.typography.bodySmall, color = c.apagado, maxLines = 2)
        Text(
            listOfNotNull(
                "Eliminado ${Fechas.corta(b.eliminada.ifEmpty { b.actualizada })}",
                plural(b.items, "ítem"),
                b.creada.takeIf { it.isNotBlank() }?.let { "Creado ${Fechas.corta(it)}" },
                b.creadaPor?.takeIf { it.isNotBlank() }?.let { "por $it" },
            ).joinToString(" · "),
            style = MaterialTheme.typography.labelSmall,
            color = c.apagado,
        )
        BotonSecundario(
            if (restaurando == b.id) "Restaurando…" else "Restaurar",
            { restaurar(b) },
            Modifier.padding(top = 8.dp),
            icono = Iconos.Restaurar,
            habilitado = restaurando == null,
        )
    }
}
