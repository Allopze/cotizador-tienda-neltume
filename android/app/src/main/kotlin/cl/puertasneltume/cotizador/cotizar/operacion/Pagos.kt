package cl.puertasneltume.cotizador.cotizar.operacion

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import cl.puertasneltume.cotizador.cotizar.CotizadorViewModel
import cl.puertasneltume.cotizador.cotizar.SelectorFecha
import cl.puertasneltume.cotizador.diseno.BotonPrincipal
import cl.puertasneltume.cotizador.diseno.BotonSecundario
import cl.puertasneltume.cotizador.diseno.BotonTexto
import cl.puertasneltume.cotizador.diseno.Campo
import cl.puertasneltume.cotizador.diseno.CampoPesos
import cl.puertasneltume.cotizador.diseno.Iconos
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.diseno.Rotulo
import cl.puertasneltume.cotizador.nucleo.api.Acciones
import cl.puertasneltume.cotizador.nucleo.modelo.Cotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.Pago
import cl.puertasneltume.cotizador.nucleo.reglas.Fechas
import cl.puertasneltume.cotizador.nucleo.reglas.aPesos
import cl.puertasneltume.cotizador.nucleo.reglas.leerPesos
import cl.puertasneltume.cotizador.nucleo.reglas.pagoAnulable
import cl.puertasneltume.cotizador.nucleo.reglas.pesos
import cl.puertasneltume.cotizador.nucleo.reglas.rangoFechaOperacion
import cl.puertasneltume.cotizador.nucleo.reglas.totalPagado

/** Pagos del seguimiento: registrar uno (hasta el saldo) y anular uno registrado por error. */
@Composable
internal fun PagosOperacion(
    vm: CotizadorViewModel,
    q: Cotizacion,
    saldo: Long,
    ocupado: Boolean,
    pedirVista: BringIntoViewRequester,
    foco: FocusRequester,
) {
    val c = Neltume.colores
    val rango = rangoFechaOperacion(q.fechaAprobacion)
    var monto by remember(q.id) { mutableStateOf("") }
    var fecha by remember(q.id) { mutableStateOf(rango.max) }
    var observacion by remember(q.id) { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    var calendario by remember { mutableStateOf(false) }
    var anular by remember { mutableStateOf<Pago?>(null) }
    Spacer(Modifier.height(16.dp))
    Text("Pagos", style = MaterialTheme.typography.titleMedium, color = c.tinta)
    if (saldo <= 0) Text("Pagado en su totalidad: ${pesos(totalPagado(q))} de ${pesos(q.montos.total)}.", style = MaterialTheme.typography.bodyMedium, color = c.verde)
    else Column(Modifier.padding(top = 8.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        CampoPesos(
            monto,
            { monto = it; error = null },
            "Monto recibido (máx. ${pesos(saldo)})",
            Modifier.bringIntoViewRequester(pedirVista),
            error = error,
            habilitado = !ocupado,
            foco = foco,
        )
        Column {
            Rotulo("Fecha del pago")
            Row(Modifier.padding(top = 4.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                BotonSecundario(Fechas.chilena(fecha), { calendario = true }, Modifier.weight(1f), icono = Iconos.Calendario, habilitado = !ocupado)
                BotonTexto("Saldo completo", { monto = saldo.toString() }, habilitado = !ocupado)
            }
        }
        Campo(observacion, { observacion = it }, "Observación", ayuda = "Transferencia, anticipo…", largoMaximo = 500, habilitado = !ocupado)
        BotonPrincipal("Registrar pago", {
            val n = leerPesos(monto).aPesos()
            error = when {
                n == null -> "Escribe un monto en pesos, sin decimales."
                n <= 0 -> "Escribe un monto mayor que cero."
                n > saldo -> "Máximo ${pesos(saldo)}."
                else -> null
            }
            if (error == null) vm.flujo({ Acciones.pago(it.id, it.actualizada, n!!, fecha, observacion) }, "Pago de ${pesos(n!!)} registrado.") { ok ->
                if (ok) {
                    monto = ""
                    observacion = ""
                }
            }
        }, Modifier.fillMaxWidth(), habilitado = !ocupado && monto.isNotBlank(), icono = Iconos.Billetera)
    }
    q.pagos.forEach { p ->
        Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(pesos(p.monto), style = MaterialTheme.typography.titleSmall, color = c.tinta)
                Text("${Fechas.larga(p.fecha)}${p.observacion?.let { " · $it" } ?: ""}", style = MaterialTheme.typography.bodySmall, color = c.apagado)
            }
            if (pagoAnulable(q)) BotonTexto(
                "Anular",
                { anular = p },
                Modifier.semantics { contentDescription = "Anular el pago de ${pesos(p.monto)} del ${Fechas.larga(p.fecha)}" },
                peligro = true,
                habilitado = !ocupado,
            )
        }
    }
    if (calendario) SelectorFecha(fecha, rango.min, rango.max, { calendario = false }) { fecha = it; calendario = false }
    anular?.let { p ->
        DialogoAnulacionPago(q, p, { anular = null }) { motivo ->
            anular = null
            vm.flujo({ Acciones.anularPago(it.id, it.actualizada, p.id, motivo) }, "Pago de ${pesos(p.monto)} anulado.")
        }
    }
}
