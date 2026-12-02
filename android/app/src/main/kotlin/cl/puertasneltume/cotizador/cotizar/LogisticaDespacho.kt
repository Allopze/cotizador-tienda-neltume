package cl.puertasneltume.cotizador.cotizar

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import cl.puertasneltume.cotizador.comun.LocalAvisos
import cl.puertasneltume.cotizador.comun.LocalContenedor
import cl.puertasneltume.cotizador.diseno.BotonIcono
import cl.puertasneltume.cotizador.diseno.BotonPrincipal
import cl.puertasneltume.cotizador.diseno.BotonSecundario
import cl.puertasneltume.cotizador.diseno.BotonTexto
import cl.puertasneltume.cotizador.diseno.Campo
import cl.puertasneltume.cotizador.diseno.ChipFiltro
import cl.puertasneltume.cotizador.diseno.Dato
import cl.puertasneltume.cotizador.diseno.Iconos
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.diseno.Rotulo
import cl.puertasneltume.cotizador.nucleo.api.Acciones
import cl.puertasneltume.cotizador.nucleo.modelo.Despacho
import cl.puertasneltume.cotizador.nucleo.modelo.LogisticaDespacho
import cl.puertasneltume.cotizador.nucleo.reglas.Fechas
import cl.puertasneltume.cotizador.nucleo.reglas.diaMesAnio
import cl.puertasneltume.cotizador.nucleo.reglas.sinTransportista
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull

// Lo que comparten la sección Despacho de la cotización y la ficha de Despachos: la lista de transportistas de la
// configuración del negocio, el selector de transportista y la logística (fecha programada, guía y seguimiento), con
// los textos de logistica-despacho.tsx (PLAN_DESPACHOS.md §6).

/** Transportistas de Ajustes → Negocio; `nombres` es null mientras se leen o si la lectura falló (`error`). */
class ListaTransportistas(val nombres: List<String>?, val error: Boolean, val reintentar: () -> Unit) {
    /** Los que se ofrecen como opción («Otro» no es un transportista). */
    val opciones: List<String> get() = nombres.orEmpty().filter { !sinTransportista(it) }
}

@Composable
fun rememberTransportistas(): ListaTransportistas {
    val api = LocalContenedor.current.api
    var nombres by remember { mutableStateOf<List<String>?>(null) }
    var error by remember { mutableStateOf(false) }
    var lecturas by remember { mutableIntStateOf(0) }
    LaunchedEffect(lecturas) {
        val r = runCatching {
            ((api.obtenerJson("api/configuracion-negocio")["configuracion"] as? JsonObject)?.get("transportistas") as? JsonArray)
                ?.mapNotNull { (it as? JsonPrimitive)?.contentOrNull }.orEmpty()
        }
        nombres = r.getOrNull()
        error = r.isFailure
    }
    return ListaTransportistas(nombres, error) { error = false; lecturas++ }
}

/** Transportista: los de la configuración como opciones y «Otro» con su nombre escrito (`CampoTransportista`). */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun CampoTransportista(
    valor: String,
    alCambiar: (String) -> Unit,
    lista: ListaTransportistas,
    habilitado: Boolean,
    rotulo: String = "Transportista",
    error: String? = null,
    clave: Any? = null,
) {
    var otro by remember(clave) { mutableStateOf(false) }
    val opciones = lista.opciones
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Rotulo(rotulo)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            opciones.forEach { t -> ChipFiltro(t, !otro && valor.equals(t, ignoreCase = true), { if (habilitado) { alCambiar(t); otro = false } }) }
            val libre = valor.isNotBlank() && opciones.none { it.equals(valor, ignoreCase = true) }
            ChipFiltro("Otro", otro || libre, { if (habilitado) { otro = true; if (!libre) alCambiar("") } })
        }
        if (lista.error) Row(verticalAlignment = Alignment.CenterVertically) {
            Text("No se pudo leer la lista de transportistas.", Modifier.weight(1f), style = MaterialTheme.typography.bodySmall, color = Neltume.colores.apagado)
            BotonTexto("Reintentar", lista.reintentar)
        }
        if (otro || (valor.isNotBlank() && lista.nombres != null && lista.nombres.none { it.equals(valor, ignoreCase = true) }))
            Campo(
                valor,
                alCambiar,
                "Nombre del transportista",
                habilitado = habilitado,
                error = error ?: if (otro && valor.isNotBlank() && sinTransportista(valor)) "Escribe el nombre del transportista." else null,
                largoMaximo = 120,
            )
        else if (error != null) Text(error, style = MaterialTheme.typography.bodySmall, color = Neltume.colores.peligro)
    }
}

/** Último día que admite la fecha programada: un año desde hoy (el servidor rechaza una posterior). */
fun maximoFechaProgramada(): String = Fechas.hoyLocal().plusYears(1).toString()

/**
 * Fecha programada, N° de guía y N° de seguimiento (`logistica_despacho`). Se editan con la cotización aprobada y su
 * nota de pedido, también después de despachar; `editable` es false con el pedido completado: entonces, como la web,
 * solo se lee lo anotado (o nada, si no hay nada). `cargando` deshabilita los campos mientras se guarda. Guardar sin
 * cambios lo avisa sin llamar al servidor; `alGuardar` recibe lo escrito y la ficha envía solo lo que cambió.
 */
@Composable
fun CamposLogistica(
    despacho: Despacho?,
    editable: Boolean,
    cargando: Boolean,
    alGuardar: (LogisticaDespacho) -> Unit,
) {
    val avisos = LocalAvisos.current
    val d = despacho ?: Despacho()
    var fecha by remember(d) { mutableStateOf(d.fechaProgramada) }
    var guia by remember(d) { mutableStateOf(d.guia ?: "") }
    var seguimiento by remember(d) { mutableStateOf(d.seguimiento ?: "") }
    var calendario by remember { mutableStateOf(false) }
    if (!editable) {
        val leidos = listOf(
            "Fecha programada" to d.fechaProgramada?.takeIf { it.isNotEmpty() }?.let { diaMesAnio(it) },
            "N° de guía" to d.guia?.takeIf { it.isNotEmpty() },
            "N° de seguimiento" to d.seguimiento?.takeIf { it.isNotEmpty() },
        ).filter { it.second != null }
        if (leidos.isNotEmpty()) Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            leidos.forEach { (rotulo, valor) -> Dato(rotulo, valor!!) }
        }
        return
    }
    val habilitado = !cargando
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Rotulo("Fecha programada")
        Row(verticalAlignment = Alignment.CenterVertically) {
            BotonSecundario(
                fecha?.let { Fechas.chilena(it) } ?: "Fecha programada",
                { calendario = true },
                Modifier.weight(1f),
                icono = Iconos.Calendario,
                habilitado = habilitado,
            )
            if (fecha != null && habilitado) BotonIcono(Iconos.Cerrar, "Quitar la fecha programada", { fecha = null })
        }
        Campo(guia, { guia = it }, "N° de guía", habilitado = habilitado, largoMaximo = 30)
        Campo(seguimiento, { seguimiento = it }, "N° de seguimiento", habilitado = habilitado, largoMaximo = 60)
        Text(
            "La guía y el seguimiento se pueden anotar también después de despachar.",
            style = MaterialTheme.typography.bodySmall,
            color = Neltume.colores.apagado,
        )
        BotonPrincipal(
            "Guardar logística",
            {
                val nueva = LogisticaDespacho(fecha, guia, seguimiento)
                // El mismo cuerpo que se enviaría: sin ninguno de los tres campos, no hay nada que guardar.
                val cuerpo = Acciones.logisticaDespacho("", "", d, nueva)
                if (CAMPOS_LOGISTICA.none { it in cuerpo }) avisos.mostrar("No hay cambios que guardar.") else alGuardar(nueva)
            },
            Modifier.fillMaxWidth().testTag("guardar-logistica"),
            cargando = cargando,
        )
    }
    if (calendario) {
        val hoy = Fechas.hoy()
        SelectorFecha(fecha ?: hoy, null, maximoFechaProgramada(), { calendario = false }) {
            fecha = it
            calendario = false
        }
    }
}

private val CAMPOS_LOGISTICA = setOf("fechaProgramada", "guia", "seguimiento")
