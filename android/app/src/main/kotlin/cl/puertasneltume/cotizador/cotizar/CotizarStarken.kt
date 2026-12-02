package cl.puertasneltume.cotizador.cotizar

import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import cl.puertasneltume.cotizador.comun.LocalContenedor
import cl.puertasneltume.cotizador.diseno.Aviso
import cl.puertasneltume.cotizador.diseno.BotonSecundario
import cl.puertasneltume.cotizador.diseno.BotonTexto
import cl.puertasneltume.cotizador.diseno.Campo
import cl.puertasneltume.cotizador.diseno.Divisor
import cl.puertasneltume.cotizador.diseno.Iconos
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.diseno.Radios
import cl.puertasneltume.cotizador.diseno.TonoAviso
import cl.puertasneltume.cotizador.nucleo.api.FalloApi
import cl.puertasneltume.cotizador.nucleo.api.texto
import cl.puertasneltume.cotizador.nucleo.modelo.Cotizacion
import cl.puertasneltume.cotizador.nucleo.reglas.bonito
import cl.puertasneltume.cotizador.nucleo.reglas.pesos
import cl.puertasneltume.cotizador.nucleo.reglas.plano
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.put

// Sacado de Secciones.kt (sin cambios) para dejarle espacio a la logística de Despachos en la sección Despacho.

/** Tarifas de Starken para el bulto de la cotización; elegir una deja su neto como valor de despacho. */
@Composable
internal fun CotizarStarken(q: Cotizacion, e: EstadoCotizador, vm: CotizadorViewModel) {
    val c = Neltume.colores
    val contenedor = LocalContenedor.current
    val alcance = rememberCoroutineScope()
    var disponible by remember { mutableStateOf<Boolean?>(null) }
    var mensaje by remember { mutableStateOf<String?>(null) }
    var resultado by remember(q.id) { mutableStateOf<JsonObject?>(null) }
    var cargando by remember { mutableStateOf(false) }
    var busqueda by remember { mutableStateOf("") }
    var ciudades by remember { mutableStateOf<List<JsonObject>>(emptyList()) }
    LaunchedEffect(Unit) {
        runCatching { contenedor.api.obtenerJson("api/starken") }.onSuccess {
            disponible = (it["disponible"] as? JsonPrimitive)?.contentOrNull == "true"
            mensaje = it.texto("mensaje")
        }.onFailure { disponible = false; mensaje = it.message }
    }
    suspend fun cargarCiudades() {
        if (ciudades.isEmpty()) ciudades = runCatching {
            (contenedor.api.obtenerJson("api/starken/ciudades", mapOf("tipo" to "destino"))["ciudades"] as? JsonArray)?.map { it.jsonObject }
        }.getOrNull().orEmpty()
    }
    fun cotizar(codigoCiudad: Int? = null) = alcance.launch {
        cargando = true
        try {
            resultado = contenedor.api.enviarJson("api/starken/cotizar", buildJsonObject {
                put("id", q.id)
                if (codigoCiudad != null) put("codigoCiudad", codigoCiudad)
            }, larga = true)
            if (resultado?.texto("estado") == "elegir_ciudad") cargarCiudades()
        } catch (x: FalloApi) {
            mensaje = x.message
        } finally {
            cargando = false
        }
    }
    Divisor(Modifier.padding(vertical = 4.dp))
    if (disponible == false) {
        Aviso(mensaje ?: "Starken no está configurado.", tono = TonoAviso.ATENCION)
        return
    }
    val r = resultado
    if (r == null) {
        BotonSecundario("Cotizar con Starken", { cotizar() }, Modifier.fillMaxWidth(), icono = Iconos.Camion, cargando = cargando, habilitado = disponible == true && !e.ocupado)
        mensaje?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = c.apagado) }
        return
    }
    when (r.texto("estado")) {
        "tarifas" -> Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            val destino = r["destino"]?.jsonObject
            Text("${r.texto("textoBulto") ?: ""} · destino ${destino?.texto("nombre")?.let(::bonito) ?: ""}", style = MaterialTheme.typography.bodySmall, color = c.apagado)
            (r["tarifas"] as? JsonArray)?.map { it.jsonObject }?.forEach { t ->
                val total = (t["costoTotal"] as JsonPrimitive).content.toDouble().toLong()
                val neto = (t["neto"] as JsonPrimitive).content.toDouble().toLong()
                val dias = (t["dias"] as JsonPrimitive).content.toDouble().toInt()
                Row(
                    Modifier.fillMaxWidth().clip(Radios.lg).border(1.dp, c.linea, Radios.lg).padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(Modifier.weight(1f)) {
                        Text("${bonito(t.texto("tipoEntrega") ?: "")} · $dias ${if (dias == 1) "día" else "días"}", style = MaterialTheme.typography.titleSmall, color = c.tinta)
                        Text("${pesos(total)} IVA incl. (${pesos(neto)} sin IVA)", style = MaterialTheme.typography.bodySmall, color = c.apagado)
                    }
                    BotonTexto("Usar", {
                        vm.editar("despacho.valor", {
                            despacho(buildJsonObject {
                                put("valor", neto)
                                if (q.despacho?.destino.isNullOrBlank()) put("destino", bonito(destino?.texto("nombre") ?: ""))
                            })
                            tarifaStarken(buildJsonObject {
                                put("tipoEntrega", t.texto("tipoEntrega"))
                                t.texto("servicio")?.let { put("servicio", it) }
                                put("dias", dias)
                                put("costoTotal", total)
                                put("ciudadDestino", destino?.texto("nombre"))
                                put("codigoCiudadDestino", (destino?.get("codigoCiudad") as JsonPrimitive).content.toDouble().toInt())
                                put("vence", t.texto("vence"))
                                put("firma", t.texto("firma"))
                                put("huellaBulto", t.texto("huellaBulto"))
                            })
                        }) { ok -> if (ok) resultado = null }
                    })
                }
            }
            BotonTexto("Cambiar ciudad", {
                resultado = buildJsonObject {
                    put("estado", "elegir_ciudad")
                    put("motivo", "no_encontrada")
                }
                busqueda = ""
                alcance.launch { cargarCiudades() }
            })
        }
        else -> Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(
                if (r.texto("motivo") == "ambigua") "Hay varias ciudades posibles para el destino. Elige una:" else "No encontré el destino en Starken. Busca la ciudad:",
                style = MaterialTheme.typography.bodySmall,
                color = c.tinta,
            )
            Campo(busqueda, { busqueda = it }, "Buscar ciudad", icono = Iconos.Buscar)
            val candidatas = (r["candidatas"] as? JsonArray)?.map { it.jsonObject }.orEmpty()
            val lista = if (busqueda.isBlank() && candidatas.isNotEmpty()) candidatas
            else ciudades.filter { ci ->
                val b = plano(busqueda)
                b.isNotEmpty() && (plano(ci.texto("nombre")).contains(b) ||
                    (ci["comunas"] as? JsonArray)?.any { plano((it as JsonPrimitive).content).contains(b) } == true)
            }.take(30)
            lista.forEach { ci ->
                Text(
                    bonito(ci.texto("nombre") ?: ""),
                    style = MaterialTheme.typography.bodyMedium,
                    color = c.verde,
                    modifier = Modifier.fillMaxWidth().clip(Radios.md).clickable { cotizar((ci["codigoCiudad"] as JsonPrimitive).content.toDouble().toInt()) }.padding(10.dp),
                )
            }
        }
    }
}
