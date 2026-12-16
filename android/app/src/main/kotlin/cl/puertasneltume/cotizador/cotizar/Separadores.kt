package cl.puertasneltume.cotizador.cotizar

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import cl.puertasneltume.cotizador.ajustes.SelectorCampo
import cl.puertasneltume.cotizador.ajustes.TextoSelector
import cl.puertasneltume.cotizador.diseno.BotonIcono
import cl.puertasneltume.cotizador.diseno.BotonPrincipal
import cl.puertasneltume.cotizador.diseno.BotonSecundario
import cl.puertasneltume.cotizador.diseno.Campo
import cl.puertasneltume.cotizador.diseno.Iconos
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.diseno.Radios
import cl.puertasneltume.cotizador.diseno.TituloSeccion
import cl.puertasneltume.cotizador.nucleo.modelo.Separador
import cl.puertasneltume.cotizador.nucleo.modelo.TipoSeparador
import cl.puertasneltume.cotizador.nucleo.reglas.LARGO_TITULO_SEPARADOR
import cl.puertasneltume.cotizador.nucleo.reglas.nombreSeparador

// Separadores del detalle, como en la web (src/app/separadores-detalle.tsx): un título, un espacio en blanco o una
// línea entre los productos. Solo ordenan la cotización del cliente; no tienen cantidad ni precio.

/**
 * Fila de un separador en la lista de productos. Se ve como en el PDF (el título en serif verde con su línea, la línea
 * verde); al editar, el espacio y la línea dicen qué son, y el menú sube, baja, corrige el título o lo quita.
 */
@Composable
fun FilaSeparador(
    s: Separador,
    editable: Boolean,
    ocupado: Boolean,
    puedeSubir: Boolean,
    puedeBajar: Boolean,
    agarre: Modifier,
    mover: (arriba: Boolean) -> Unit,
    editarTitulo: () -> Unit,
    quitar: () -> Unit,
) {
    val c = Neltume.colores
    var menu by remember { mutableStateOf(false) }
    val nombre = nombreSeparador(s)
    val acciones = buildList {
        if (editable && !ocupado) {
            if (s.tipo == TipoSeparador.TITULO) add(CustomAccessibilityAction("Corregir título") { editarTitulo(); true })
            if (puedeSubir) add(CustomAccessibilityAction("Mover arriba") { mover(true); true })
            if (puedeBajar) add(CustomAccessibilityAction("Mover abajo") { mover(false); true })
            add(CustomAccessibilityAction("Quitar") { quitar(); true })
        }
    }
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = if (editable) 48.dp else 16.dp)
            .semantics { customActions = acciones },
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            when (s.tipo) {
                TipoSeparador.TITULO -> {
                    Text(
                        s.texto.orEmpty(),
                        style = MaterialTheme.typography.headlineSmall,
                        color = c.verde,
                        modifier = Modifier
                            .padding(top = 8.dp, bottom = 6.dp)
                            .clickable(enabled = editable && !ocupado, onClickLabel = "Corregir título", onClick = editarTitulo)
                            .semantics { heading() },
                    )
                    Box(Modifier.fillMaxWidth().height(1.dp).background(c.verde))
                }
                TipoSeparador.LINEA -> Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(
                        Modifier.weight(1f).height(2.dp).background(c.verde)
                            .semantics { contentDescription = TipoSeparador.LINEA.nombre },
                    )
                    if (editable) {
                        Spacer(Modifier.width(10.dp))
                        Text(TipoSeparador.LINEA.nombre, style = MaterialTheme.typography.labelSmall, color = c.apagado)
                    }
                }
                TipoSeparador.ESPACIO ->
                    if (editable) Text(
                        TipoSeparador.ESPACIO.nombre,
                        style = MaterialTheme.typography.labelSmall,
                        color = c.apagado,
                        modifier = Modifier.border(1.dp, c.lineaFuerte, Radios.md).padding(horizontal = 10.dp, vertical = 4.dp),
                    )
                    else Spacer(Modifier.height(16.dp).semantics { contentDescription = TipoSeparador.ESPACIO.nombre })
            }
        }
        if (editable) {
            Icon(Iconos.Agarre, "Arrastrar para ordenar", tint = c.lineaFuerte, modifier = agarre.padding(10.dp).size(20.dp))
            Box {
                BotonIcono(Iconos.MasOpciones, "Acciones ${if (s.tipo == TipoSeparador.LINEA) "de la" else "del"} $nombre", { menu = true }, habilitado = !ocupado)
                DropdownMenu(menu, { menu = false }, shape = Radios.lg, containerColor = c.superficie) {
                    if (s.tipo == TipoSeparador.TITULO) ItemMenu("Corregir título", Iconos.Lapiz) { menu = false; editarTitulo() }
                    if (puedeSubir) ItemMenu("Mover arriba", Iconos.FlechaArriba) { menu = false; mover(true) }
                    if (puedeBajar) ItemMenu("Mover abajo", Iconos.FlechaAbajo) { menu = false; mover(false) }
                    ItemMenu("Quitar", Iconos.Basura, peligro = true) { menu = false; quitar() }
                }
            }
        }
    }
}

private val AYUDA_TIPO = mapOf(
    TipoSeparador.TITULO to "Un encabezado para un grupo de productos, por ejemplo «Puertas interiores».",
    TipoSeparador.ESPACIO to "Una separación en blanco entre dos grupos.",
    TipoSeparador.LINEA to "Una línea que divide el detalle.",
)

/** Lo que se pidió en el diálogo: un separador nuevo (con su lugar) o el texto corregido de un título. */
data class SeparadorPedido(val tipo: TipoSeparador, val texto: String?, val posicion: Int)

/**
 * Hoja para agregar un separador (qué poner y dónde: antes del primer producto o después de cualquiera) o corregir el texto de
 * un título (`titulo` con su texto actual).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HojaSeparador(
    productos: List<String>,
    posicionInicial: Int,
    titulo: Separador? = null,
    responder: (SeparadorPedido?) -> Unit,
) {
    val c = Neltume.colores
    var tipo by remember { mutableStateOf(titulo?.tipo ?: TipoSeparador.TITULO) }
    var texto by remember { mutableStateOf(titulo?.texto.orEmpty()) }
    var posicion by remember { mutableStateOf(posicionInicial.coerceIn(0, productos.size)) }
    var lugares by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val textoLugar = { p: Int ->
        when {
            p == 0 -> "Antes del primer producto"
            p == productos.size -> "Al final, después de $p. ${productos[p - 1]}"
            else -> "Después de $p. ${productos[p - 1]}"
        }
    }
    fun confirmar() {
        val limpio = texto.trim()
        if (tipo == TipoSeparador.TITULO && limpio.isEmpty()) error = "Escribe el texto del título."
        else responder(SeparadorPedido(tipo, if (tipo == TipoSeparador.TITULO) limpio else null, posicion))
    }
    val estado = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ModalBottomSheet({ responder(null) }, sheetState = estado, containerColor = c.superficie) {
        Column(
            Modifier
                .fillMaxWidth()
                .imePadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
                .navigationBarsPadding()
                .padding(bottom = 16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            TituloSeccion(if (titulo != null) "Corregir título" else "Agregar separador")
            if (titulo == null) {
                Text("Qué poner entre los productos", style = MaterialTheme.typography.titleSmall, color = c.tinta)
                TipoSeparador.entries.forEach { t ->
                    OpcionTipo(t, t == tipo) { tipo = t; error = null }
                }
            }
            if (tipo == TipoSeparador.TITULO) Campo(
                texto,
                { texto = it; error = null },
                "Texto del título",
                error = error,
                largoMaximo = LARGO_TITULO_SEPARADOR,
                placeholder = "Ej.: Puertas interiores",
                accionIme = ImeAction.Done,
                alAccion = ::confirmar,
            )
            if (titulo == null) Box {
                SelectorCampo("Dónde", textoLugar(posicion), habilitado = true, alPulsar = { lugares = true }) {
                    TextoSelector(textoLugar(posicion))
                }
                DropdownMenu(lugares, { lugares = false }, shape = Radios.lg, containerColor = c.superficie) {
                    (0..productos.size).forEach { p ->
                        ItemMenu(textoLugar(p), if (p == posicion) Iconos.Check else Iconos.Lista) { posicion = p; lugares = false }
                    }
                }
            }
            Text("Solo ordena la cotización del cliente: no cambia cantidades ni precios.", style = MaterialTheme.typography.bodySmall, color = c.apagado)
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                BotonSecundario("Cancelar", { responder(null) }, Modifier.weight(1f))
                BotonPrincipal(if (titulo != null) "Guardar" else "Agregar", ::confirmar, Modifier.weight(1f))
            }
        }
    }
}

@Composable
private fun OpcionTipo(t: TipoSeparador, elegido: Boolean, alElegir: () -> Unit) {
    val c = Neltume.colores
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 56.dp)
            .clip(Radios.lg)
            .background(if (elegido) c.verdeVelo else c.superficie)
            .border(1.dp, if (elegido) c.verde else c.linea, Radios.lg)
            .clickable(onClick = alElegir)
            .semantics(mergeDescendants = true) {
                role = Role.RadioButton
                selected = elegido
            }
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(t.nombre, style = MaterialTheme.typography.titleSmall, color = c.tinta)
            Text(AYUDA_TIPO.getValue(t), style = MaterialTheme.typography.bodySmall, color = c.apagado, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
        if (elegido) {
            Spacer(Modifier.width(8.dp))
            Icon(Iconos.Check, null, tint = c.verde, modifier = Modifier.size(18.dp))
        }
    }
}
