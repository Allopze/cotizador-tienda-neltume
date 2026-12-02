package cl.puertasneltume.cotizador.cotizar.panel

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CornerSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.dp
import cl.puertasneltume.cotizador.comun.LocalMargenAvisos
import cl.puertasneltume.cotizador.cotizar.CotizadorViewModel
import cl.puertasneltume.cotizador.cotizar.EstadoCotizador
import cl.puertasneltume.cotizador.cotizar.Operacion
import cl.puertasneltume.cotizador.diseno.BotonPrincipal
import cl.puertasneltume.cotizador.diseno.BotonSecundario
import cl.puertasneltume.cotizador.diseno.Iconos
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.diseno.Radios
import cl.puertasneltume.cotizador.diseno.Rotulo
import cl.puertasneltume.cotizador.diseno.TotalAnimado
import cl.puertasneltume.cotizador.nucleo.modelo.Cotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.EstadoCotizacion
import cl.puertasneltume.cotizador.nucleo.reglas.esEditable
import cl.puertasneltume.cotizador.nucleo.reglas.indicesMedidaSinTipo
import cl.puertasneltume.cotizador.nucleo.reglas.plural
import cl.puertasneltume.cotizador.nucleo.reglas.vencida

/** Acción principal de una emitida, esté o no en modo edición (la web no la cambia al modificar). */
const val REGISTRAR_APROBACION = "Registrar aprobación del cliente"

/**
 * Barra fija del total: el total que sube contando (o el parcial con lo pendiente) y la acción principal según el
 * estado, como `quote-toolbar` de la web. En una emitida, «Modificar» / «Terminar» va junto al total y «Registrar
 * aprobación del cliente» debajo, a lo ancho: los dos a la vista sin bajar por la lista, también en 360 dp.
 */
@Composable
fun BarraTotal(q: Cotizacion, e: EstadoCotizador, admin: Boolean, panel: EstadoPanel, vm: CotizadorViewModel, irAPendiente: (Int) -> Unit) {
    val c = Neltume.colores
    val pendientes = q.incompletos.size
    val sinTipo = indicesMedidaSinTipo(q)
    val margen = LocalMargenAvisos.current
    val densidad = LocalDensity.current
    val emitida = q.estado == EstadoCotizacion.EMITIDA
    DisposableEffect(Unit) { onDispose { margen.valor = 0.dp } }
    Column(
        Modifier
            .fillMaxWidth()
            .onSizeChanged { margen.valor = with(densidad) { it.height.toDp() } }
            .shadow(10.dp, Radios.hoja.copy(bottomStart = CornerSize(0.dp), bottomEnd = CornerSize(0.dp)), ambientColor = Color(0x22000000))
            .background(c.superficie)
            .padding(horizontal = 16.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Rotulo(if (pendientes > 0) "Total parcial" else "Total del pedido")
                TotalAnimado(q.montos.total, estilo = MaterialTheme.typography.headlineMedium)
                if (pendientes > 0) Text(
                    "${plural(pendientes, "pendiente")} sin valorizar ↑",
                    style = MaterialTheme.typography.labelMedium,
                    color = c.pendiente,
                    modifier = Modifier.clickable { irAPendiente(q.incompletos.first().indice) },
                ) else Text("IVA incluido · CLP", style = MaterialTheme.typography.labelSmall, color = c.apagado)
            }
            if (emitida && esEditable(q)) {
                val modificando = panel.puedeModificar(q)
                Spacer(Modifier.width(12.dp))
                BotonSecundario(
                    if (modificando) "Terminar" else "Modificar",
                    { panel.alternarModificar(q) },
                    habilitado = !e.ocupado,
                    icono = if (modificando) Iconos.Check else Iconos.Lapiz,
                )
            }
        }
        // La acción principal va a lo ancho, bajo el total: junto a él, en 360 dp, recortaba el monto.
        if (q.estado == EstadoCotizacion.BORRADOR) {
            val resolver = sinTipo.isNotEmpty() && pendientes == 0
            val puede = q.solicitudes.isNotEmpty() && pendientes == 0 && sinTipo.isEmpty()
            BotonPrincipal(
                if (resolver) "Resolver medida" else "Emitir y generar PDF",
                { if (resolver) irAPendiente(sinTipo.first()) else vm.emitir(admin) },
                Modifier.fillMaxWidth(),
                habilitado = (puede || resolver) && !e.ocupado,
                cargando = e.enCurso == Operacion.EMITIR,
                icono = Iconos.Archivo,
            )
        }
        if (emitida) {
            BotonPrincipal(
                REGISTRAR_APROBACION,
                vm::aprobar,
                Modifier.fillMaxWidth(),
                habilitado = !e.ocupado,
                cargando = e.enCurso == Operacion.APROBAR,
                icono = Iconos.Check,
            )
            if (vencida(q)) Text("La vigencia terminó: se pedirá confirmar antes de aprobar.", style = MaterialTheme.typography.labelSmall, color = c.apagado)
        }
        val faltan = buildList {
            if (q.estado == EstadoCotizacion.BORRADOR && q.solicitudes.isEmpty()) add("Agrega al menos un producto.")
            if (pendientes > 0) add("Completa o quita ${plural(pendientes, "ítem pendiente", "ítems pendientes")} para emitir.")
            if (sinTipo.isNotEmpty()) add("Indica si la medida es de hoja o de vano en ${plural(sinTipo.size, "puerta")}.")
        }
        if (q.estado == EstadoCotizacion.BORRADOR && faltan.isNotEmpty())
            Text(faltan.joinToString(" "), style = MaterialTheme.typography.labelSmall, color = c.apagado)
    }
}
