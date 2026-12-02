package cl.puertasneltume.cotizador.despachos

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import cl.puertasneltume.cotizador.cotizar.CampoTransportista
import cl.puertasneltume.cotizador.cotizar.ListaTransportistas
import cl.puertasneltume.cotizador.cotizar.SelectorFecha
import cl.puertasneltume.cotizador.diseno.BotonPrincipal
import cl.puertasneltume.cotizador.diseno.BotonSecundario
import cl.puertasneltume.cotizador.diseno.Campo
import cl.puertasneltume.cotizador.diseno.Iconos
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.diseno.Radios
import cl.puertasneltume.cotizador.diseno.Rotulo
import cl.puertasneltume.cotizador.nucleo.modelo.FilaDespacho
import cl.puertasneltume.cotizador.nucleo.reglas.Fechas
import cl.puertasneltume.cotizador.nucleo.reglas.rangoFechaOperacion
import cl.puertasneltume.cotizador.nucleo.reglas.sinTransportista

/** Una confirmación pendiente: lo que dice el servidor en `etapa.accion` y lo que se hace al aceptar. */
class Confirmacion(val titulo: String, val texto: String, val aceptar: String, val alAceptar: () -> Unit)

/** Confirmar una acción de la etapa con el título y el texto que trae la fila. */
@Composable
fun DialogoConfirmar(confirmacion: Confirmacion, alCerrar: () -> Unit) {
    val c = Neltume.colores
    AlertDialog(
        onDismissRequest = alCerrar,
        shape = Radios.hoja,
        containerColor = c.superficie,
        title = { Text(confirmacion.titulo, style = MaterialTheme.typography.headlineSmall, color = c.tinta) },
        text = { Text(confirmacion.texto, style = MaterialTheme.typography.bodyMedium, color = c.tintaSuave) },
        confirmButton = {
            BotonPrincipal(confirmacion.aceptar, {
                alCerrar()
                confirmacion.alAceptar()
            })
        },
        dismissButton = { BotonSecundario("Cancelar", alCerrar) },
    )
}

/** Lo que se anota al registrar el despacho; `fecha` es el día de salida (YYYY-MM-DD). */
data class DatosSalida(val transportista: String, val fecha: String, val guia: String, val seguimiento: String)

/**
 * «Registrar despacho»: transportista (obligatorio), fecha de salida (hoy por omisión, desde la aprobación), N° de guía
 * y N° de seguimiento opcionales. Sin transportista dice «Indica el transportista.» y no sigue.
 */
@Composable
fun DialogoRegistrarDespacho(
    f: FilaDespacho,
    transportistas: ListaTransportistas,
    alCerrar: () -> Unit,
    alRegistrar: (DatosSalida) -> Unit,
) {
    val c = Neltume.colores
    val rango = rangoFechaOperacion(f.aprobada)
    var transportista by remember { mutableStateOf(f.despacho.transporte?.takeIf { !sinTransportista(it) } ?: "") }
    var fecha by remember { mutableStateOf(rango.max) }
    var guia by remember { mutableStateOf(f.despacho.guia ?: "") }
    var seguimiento by remember { mutableStateOf(f.despacho.seguimiento ?: "") }
    var error by remember { mutableStateOf<String?>(null) }
    var calendario by remember { mutableStateOf(false) }
    AlertDialog(
        onDismissRequest = alCerrar,
        shape = Radios.hoja,
        containerColor = c.superficie,
        title = { Text("Registrar despacho", style = MaterialTheme.typography.headlineSmall, color = c.tinta) },
        text = {
            Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                CampoTransportista(transportista, { transportista = it; error = null }, transportistas, habilitado = true, error = error)
                Rotulo("Fecha de salida")
                BotonSecundario(Fechas.chilena(fecha), { calendario = true }, Modifier.fillMaxWidth(), icono = Iconos.Calendario)
                Campo(guia, { guia = it }, "N° de guía (opcional)", largoMaximo = 30)
                Campo(seguimiento, { seguimiento = it }, "N° de seguimiento (opcional)", largoMaximo = 60)
            }
        },
        confirmButton = {
            BotonPrincipal("Registrar despacho", {
                if (sinTransportista(transportista)) error = "Indica el transportista."
                else alRegistrar(DatosSalida(transportista.trim(), fecha, guia.trim(), seguimiento.trim()))
            })
        },
        dismissButton = { BotonSecundario("Cancelar", alCerrar) },
    )
    if (calendario) SelectorFecha(fecha, rango.min, rango.max, { calendario = false }) {
        fecha = it
        calendario = false
    }
}
