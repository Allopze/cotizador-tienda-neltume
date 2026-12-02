package cl.puertasneltume.cotizador.cotizar.panel

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.height
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.clearAndSetSemantics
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
fun BarraTotal(
    q: Cotizacion,
    e: EstadoCotizador,
    admin: Boolean,
    panel: EstadoPanel,
    vm: CotizadorViewModel,
    irASeguimiento: () -> Unit = {},
    irAPendiente: (Int) -> Unit,
) {
    val c = Neltume.colores
    val pendientes = q.incompletos.size
    val sinTipo = indicesMedidaSinTipo(q)
    val margen = LocalMargenAvisos.current
    val densidad = LocalDensity.current
    val emitida = q.estado == EstadoCotizacion.EMITIDA
    // Como la web: los pendientes cuentan también las puertas sin hoja o vano, y el enlace lleva al primero.
    val indicePendiente = q.incompletos.firstOrNull()?.indice ?: sinTipo.firstOrNull()
    val conPrecio = q.solicitudes.size - q.incompletos.map { it.indice }.toSet().size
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
                if (pendientes > 0) {
                    Text("IVA incluido · $conPrecio de ${q.solicitudes.size} ítems con precio", style = MaterialTheme.typography.labelSmall, color = c.apagado)
                    Avance(conPrecio.toFloat() / q.solicitudes.size.coerceAtLeast(1))
                } else Text("IVA incluido · CLP", style = MaterialTheme.typography.labelSmall, color = c.apagado)
                if (indicePendiente != null) Text(
                    "${plural(pendientes + sinTipo.size, "pendiente")} ↑",
                    style = MaterialTheme.typography.labelMedium,
                    color = c.pendiente,
                    modifier = Modifier.clickable { irAPendiente(indicePendiente) }.padding(vertical = 4.dp),
                )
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
        if (q.estado == EstadoCotizacion.APROBADA)
            BotonPrincipal("Ver seguimiento del pedido", irASeguimiento, Modifier.fillMaxWidth(), icono = Iconos.Derecha)
        val faltan = buildList {
            if (q.estado == EstadoCotizacion.BORRADOR && q.solicitudes.isEmpty()) add("Agrega al menos un producto.")
            if (pendientes > 0) add("Completa o quita ${plural(pendientes, "ítem pendiente", "ítems pendientes")} para emitir.")
            if (sinTipo.isNotEmpty()) add("Indica si la medida es de hoja o de vano en ${plural(sinTipo.size, "puerta")}.")
        }
        if (q.estado == EstadoCotizacion.BORRADOR && faltan.isNotEmpty())
            Text(faltan.joinToString(" "), style = MaterialTheme.typography.labelSmall, color = c.apagado)
    }
}

/** Cuánto del pedido suma ya el total parcial (`quote-avance` de la web): decorativa, el texto de arriba lo dice. */
@Composable
private fun Avance(fraccion: Float) {
    val c = Neltume.colores
    Box(Modifier.padding(top = 4.dp).fillMaxWidth(0.8f).height(4.dp).clip(Radios.pildora).background(c.linea).clearAndSetSemantics {}) {
        Box(Modifier.fillMaxWidth(fraccion.coerceIn(0f, 1f)).height(4.dp).clip(Radios.pildora).background(c.verde))
    }
}
