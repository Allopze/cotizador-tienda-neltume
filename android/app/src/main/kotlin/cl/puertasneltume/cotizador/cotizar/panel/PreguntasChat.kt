package cl.puertasneltume.cotizador.cotizar.panel

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import cl.puertasneltume.cotizador.catalogo.HojaAltaCatalogo
import cl.puertasneltume.cotizador.catalogo.textoBotonAlta
import cl.puertasneltume.cotizador.diseno.BotonSecundario
import cl.puertasneltume.cotizador.diseno.BotonTexto
import cl.puertasneltume.cotizador.diseno.Iconos
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.diseno.Radios
import cl.puertasneltume.cotizador.nucleo.modelo.Cotizacion
import cl.puertasneltume.cotizador.nucleo.reglas.CampoMedida
import cl.puertasneltume.cotizador.nucleo.reglas.NumerosCL
import cl.puertasneltume.cotizador.nucleo.reglas.PreguntaPendiente
import cl.puertasneltume.cotizador.nucleo.reglas.leerMedida
import cl.puertasneltume.cotizador.nucleo.reglas.metrosTexto
import cl.puertasneltume.cotizador.nucleo.reglas.plural

// Las preguntas de los ítems pendientes en el chat (preguntas-pendientes.tsx), fuera de Chat.kt para que no crezca.

private const val MAX_BOTONES = 10

@Composable
internal fun ChipOpcion(texto: String, descripcion: String, sugerencia: String? = null, habilitado: Boolean = true, alPulsar: () -> Unit) {
    val c = Neltume.colores
    Column(
        Modifier
            .heightIn(min = 44.dp)
            .clip(Radios.pildora)
            .background(if (sugerencia != null) c.verdeVelo else c.superficie)
            .border(1.dp, if (sugerencia != null) c.verde.copy(alpha = 0.4f) else c.lineaMedia, Radios.pildora)
            .clickable(enabled = habilitado, onClick = alPulsar)
            .semantics { contentDescription = descripcion }
            .padding(horizontal = 14.dp, vertical = 8.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(texto, style = MaterialTheme.typography.labelMedium.copy(fontSize = 14.sp), color = if (habilitado) c.tinta else c.apagado)
        if (sugerencia != null) Text(sugerencia, style = MaterialTheme.typography.labelSmall, color = c.verde)
    }
}

/** Preguntas de los ítems pendientes: botones, menú o campo; cada respuesta se guarda al instante. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun PreguntasChat(
    q: Cotizacion,
    preguntas: List<PreguntaPendiente>,
    editable: Boolean,
    guardando: String?,
    altaGuardada: (PreguntaPendiente) -> Unit = {},
    // Antes de `responder`, que es la lambda final: las llamadas de Chat.kt siguen igual.
    encabezado: Boolean = true,
    responder: (PreguntaPendiente, Any) -> Unit,
) {
    val c = Neltume.colores
    var altaAbierta by rememberSaveable { mutableStateOf<String?>(null) }
    Column(Modifier.padding(top = 4.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        if (encabezado) Text(
            "Faltan datos en ${plural(q.incompletos.size, "producto")}. Elige una opción (se guarda al elegir) o escríbelo en tu próximo mensaje.",
            style = MaterialTheme.typography.bodySmall,
            color = c.apagado,
        )
        preguntas.forEach { p ->
            val ocupada = guardando == "pendiente.${p.clave}"
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(p.texto + if (ocupada) " · Guardando…" else "", style = MaterialTheme.typography.titleSmall, color = c.tinta)
                p.detalle?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = c.tintaSuave) }
                if (p.opciones.size > MAX_BOTONES) MenuOpciones(p, editable && !ocupada) { responder(p, it) }
                else if (p.opciones.isNotEmpty()) FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    p.opciones.forEach { o ->
                        ChipOpcion(o.etiqueta, "${o.etiqueta}${o.sugerencia?.let { " (${it.lowercase()})" } ?: ""} · ${p.texto} · se guarda al elegir", o.sugerencia, editable && !ocupada) { responder(p, o.valor) }
                    }
                }
                p.entrada?.let { EntradaPregunta(p, editable && !ocupada) { v -> responder(p, v) } }
                // «Crear en el catálogo» como en preguntas-pendientes.tsx: deja el producto para todas las cotizaciones.
                if (p.alta != null && editable) BotonTexto(textoBotonAlta(p)!!, { altaAbierta = p.clave }, habilitado = !ocupada)
            }
            if (altaAbierta == p.clave && p.alta != null) HojaAltaCatalogo(p.alta!!, alCerrar = { altaAbierta = null }) {
                altaAbierta = null
                altaGuardada(p)
            }
        }
    }
}

@Composable
private fun MenuOpciones(p: PreguntaPendiente, habilitado: Boolean, elegir: (Any) -> Unit) {
    var abierto by remember { mutableStateOf(false) }
    Box {
        BotonSecundario("Elegir ${p.etiqueta?.lowercase() ?: "opción"} (${p.opciones.size})", { abierto = true }, habilitado = habilitado, icono = Iconos.Abajo)
        DropdownMenu(abierto, { abierto = false }, Modifier.heightIn(max = 360.dp)) {
            p.opciones.forEach { o ->
                DropdownMenuItem(text = { Text(o.etiqueta + (o.sugerencia?.let { " · $it" } ?: "")) }, onClick = {
                    abierto = false
                    elegir(o.valor)
                })
            }
        }
    }
}

@Composable
private fun EntradaPregunta(p: PreguntaPendiente, habilitado: Boolean, responder: (Any) -> Unit) {
    val e = p.entrada!!
    val enMetros = e.unidad == "m"
    var texto by remember(p.clave) { mutableStateOf("") }
    var error by remember(p.clave) { mutableStateOf<String?>(null) }
    val rango = if (enMetros) "entre ${metrosTexto(e.min)} y ${metrosTexto(e.max)} m"
    else "entre ${e.min.toInt()} y ${NumerosCL.agruparMiles(e.max.toInt().toString())}"
    fun aplicar() {
        val valor: Double? = if (enMetros) leerMedida(texto, e.familia ?: "PUERTA", if (p.campo?.clave == "ancho") CampoMedida.ANCHO else CampoMedida.ALTO)
        else texto.trim().replace(',', '.').toDoubleOrNull()
        val valido = valor != null && valor.isFinite() && (enMetros || valor == Math.floor(valor)) && valor >= e.min - 1e-9 && valor <= e.max + 1e-9
        if (!valido) {
            error = if (enMetros) "Indica una medida $rango: en metros (${metrosTexto(e.min)}) o con «cm» o «mm» (${Math.round(e.min * 100)} cm)."
            else "Indica un número entero $rango."
            return
        }
        error = null
        responder(if (enMetros) valor!! else valor!!.toInt())
        texto = ""
    }
    Row(verticalAlignment = Alignment.Top) {
        cl.puertasneltume.cotizador.diseno.Campo(
            texto,
            { texto = it; error = null },
            if (enMetros) "${metrosTexto(e.min)}–${metrosTexto(e.max)} m" else "Cantidad",
            Modifier.weight(1f),
            error = error,
            teclado = if (enMetros) KeyboardType.Decimal else KeyboardType.Number,
            accionIme = androidx.compose.ui.text.input.ImeAction.Done,
            alAccion = ::aplicar,
            habilitado = habilitado,
        )
        Spacer(Modifier.width(8.dp))
        BotonSecundario("Aplicar", ::aplicar, Modifier.padding(top = 6.dp), habilitado = habilitado && texto.isNotBlank())
    }
}
