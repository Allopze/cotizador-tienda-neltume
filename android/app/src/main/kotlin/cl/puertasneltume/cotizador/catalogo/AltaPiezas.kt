package cl.puertasneltume.cotizador.catalogo

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import cl.puertasneltume.cotizador.diseno.BotonPrincipal
import cl.puertasneltume.cotizador.diseno.BotonSecundario
import cl.puertasneltume.cotizador.diseno.FormaGlobo
import cl.puertasneltume.cotizador.diseno.FormaGloboAsistente
import cl.puertasneltume.cotizador.diseno.Hoja
import cl.puertasneltume.cotizador.diseno.Iconos
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.nucleo.modelo.Producto
import cl.puertasneltume.cotizador.nucleo.reglas.CampoMedida
import cl.puertasneltume.cotizador.nucleo.reglas.Limites
import cl.puertasneltume.cotizador.nucleo.reglas.PrefillAlta
import cl.puertasneltume.cotizador.nucleo.reglas.decimalCampo
import cl.puertasneltume.cotizador.nucleo.reglas.leerMedida
import cl.puertasneltume.cotizador.nucleo.reglas.nombreProducto

// Piezas del alta de producto (AltaProducto.kt): medidas, prellenado, resultado y globos de la conversación.

/** Los campos del alta prellenados desde un ítem pendiente (`inicial` de alta-producto.tsx); vacíos sin prellenado. */
internal fun camposDe(inicial: PrefillAlta?): Map<CampoAlta, String> {
    val vacio = CampoAlta.entries.associateWith { "" }
    if (inicial == null) return vacio
    return vacio + mapOf(
        CampoAlta.FAMILIA to (inicial.familia ?: ""),
        CampoAlta.MODELO to (inicial.modelo ?: ""),
        CampoAlta.MADERA to (inicial.madera ?: ""),
        CampoAlta.MEDIDA to (inicial.medida ?: ""),
        CampoAlta.ANCHO_MIN to (inicial.anchoMin?.let(::decimalCampo) ?: ""),
        CampoAlta.ANCHO_MAX to (inicial.anchoMax?.let(::decimalCampo) ?: ""),
        CampoAlta.LARGO to (inicial.largo?.let(::decimalCampo) ?: ""),
    )
}

/**
 * El primer dato que falta tras un prellenado, para llevarle el foco como la web: el tipo de producto si no viene;
 * si no, el primer campo visible vacío (sin contar el estilo, que es opcional).
 */
internal fun primeroPorCompletar(campos: Map<CampoAlta, String>): CampoAlta? {
    val familia = campos.getValue(CampoAlta.FAMILIA)
    if (familia.isEmpty()) return CampoAlta.FAMILIA
    val visibles = listOf(CampoAlta.MODELO, CampoAlta.MADERA) +
        (if (familia == "PUERTA") listOf(CampoAlta.ANCHO_MIN, CampoAlta.ANCHO_MAX) else listOf(CampoAlta.MEDIDA)) +
        listOf(CampoAlta.LARGO, CampoAlta.PRECIO)
    return visibles.firstOrNull { campos.getValue(it).isBlank() }
}

internal class MedidasAlta(val anchoMin: Double?, val anchoMax: Double?, val largo: Double?, val errores: Map<CampoAlta, String>)

/**
 * Medidas del alta con el mismo lector que el detalle y el chat (`medidasAlta`): «0,80», «80 cm», «2100 mm». Un
 * campo vacío pide el dato; uno ilegible o fuera de rango dice el rango y cómo escribirlo.
 */
internal fun medidasAlta(c: Map<CampoAlta, String>): MedidasAlta {
    val familia = c.getValue(CampoAlta.FAMILIA)
    val puerta = familia == "PUERTA"
    val errores = LinkedHashMap<CampoAlta, String>()
    fun leer(nombre: CampoAlta, campo: CampoMedida, vacio: String): Double? {
        val texto = c.getValue(nombre).trim()
        if (texto.isEmpty()) {
            errores[nombre] = vacio
            return null
        }
        val valor = leerMedida(texto, familia, campo)
        if (valor == null) errores[nombre] = Limites.errorMedida(campo, familia)
        return valor
    }
    val anchoMin = if (puerta) leer(CampoAlta.ANCHO_MIN, CampoMedida.ANCHO, "Escribe el ancho mínimo.") else null
    val anchoMax = if (puerta) leer(CampoAlta.ANCHO_MAX, CampoMedida.ANCHO, "Escribe el ancho máximo.") else null
    val largo = leer(CampoAlta.LARGO, CampoMedida.ALTO, if (puerta) "Escribe el alto." else "Escribe el largo.")
    return MedidasAlta(anchoMin, anchoMax, largo, errores)
}

/** Resultado del alta: lo guardado y cómo seguir. */
@Composable
internal fun ProductoAgregado(p: Producto, vm: AltaViewModel, modifier: Modifier) {
    val c = Neltume.colores
    Column(
        modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(vertical = 24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Hoja(Modifier.fillMaxWidth().semantics { liveRegion = LiveRegionMode.Polite }, relleno = androidx.compose.foundation.layout.PaddingValues(24.dp)) {
            Box(Modifier.align(Alignment.CenterHorizontally).size(64.dp).clip(CircleShape).background(c.verdeVelo), contentAlignment = Alignment.Center) {
                Icon(Iconos.Check, null, tint = c.verde, modifier = Modifier.size(30.dp))
            }
            Spacer(Modifier.height(14.dp))
            Text("Producto agregado", Modifier.align(Alignment.CenterHorizontally).semantics { heading() }, style = MaterialTheme.typography.headlineSmall, color = c.tinta)
            Spacer(Modifier.height(4.dp))
            Text(nombreProducto(p.descripcion), Modifier.align(Alignment.CenterHorizontally), style = MaterialTheme.typography.titleMedium, color = c.tinta)
            Text(
                "Código ${p.codigo} · ${if (vm.mensajes.isNotEmpty()) "Completado con el asistente y revisado por ti." else "Ingresado a mano."}",
                Modifier.align(Alignment.CenterHorizontally).padding(top = 4.dp),
                style = MaterialTheme.typography.bodySmall,
                color = c.apagado,
            )
            Spacer(Modifier.height(20.dp))
            BotonPrincipal("Agregar otra medida o madera de ${nombreProducto(p.modelo)}", vm::otroComoEste, Modifier.fillMaxWidth(), icono = Iconos.Mas)
            Spacer(Modifier.height(10.dp))
            BotonSecundario("Agregar otro producto", vm::reiniciar, Modifier.fillMaxWidth())
        }
    }
}

/** Globo de la conversación con el asistente: «TÚ» a la derecha, «NELTUME» a la izquierda. */
@Composable
internal fun GloboAlta(m: MensajeAlta, vivo: Boolean) {
    val c = Neltume.colores
    val propio = m.rol == "usuario"
    Column(Modifier.fillMaxWidth(), horizontalAlignment = if (propio) Alignment.End else Alignment.Start) {
        Text(if (propio) "TÚ" else "NELTUME", style = MaterialTheme.typography.labelSmall, color = c.apagado)
        Spacer(Modifier.height(2.dp))
        Text(
            m.texto,
            Modifier
                .widthIn(max = 520.dp)
                .clip(if (propio) FormaGlobo else FormaGloboAsistente)
                .background(if (propio) c.verdeVelo else c.tonal)
                .padding(horizontal = 12.dp, vertical = 8.dp)
                .let { if (vivo && !propio) it.semantics { liveRegion = LiveRegionMode.Polite } else it },
            style = MaterialTheme.typography.bodyMedium,
            color = c.tinta,
        )
    }
}
