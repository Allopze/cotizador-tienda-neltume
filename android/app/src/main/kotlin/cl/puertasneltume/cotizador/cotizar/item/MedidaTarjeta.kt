package cl.puertasneltume.cotizador.cotizar.item

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import cl.puertasneltume.cotizador.cotizar.CotizadorViewModel
import cl.puertasneltume.cotizador.diseno.BotonSecundario
import cl.puertasneltume.cotizador.diseno.BotonTexto
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.diseno.Radios
import cl.puertasneltume.cotizador.nucleo.modelo.Cotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.TipoMedida
import cl.puertasneltume.cotizador.nucleo.reglas.indicesMedidaSinTipo

/** Confirma hoja o vano de una o varias puertas (`elegirTipoMedida` de la web). */
private fun CotizadorViewModel.elegirTipoMedida(indices: List<Int>, tipo: TipoMedida) =
    guardarAhora("item.${indices.first()}.tipoMedida", { indices.forEach { tipoMedida(it, tipo) } })

/**
 * Puerta con una medida pedida sin decir si es de hoja o de vano: falta aclararlo antes de emitir. Mismo bloque que
 * la web («Falta confirmar la medida», cotizacion-panel.tsx), con «todas de hoja / todas de vano» en la primera.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun BloqueMedidaSinTipo(q: Cotizacion, indice: Int, editable: Boolean, ocupado: Boolean, vm: CotizadorViewModel) {
    val c = Neltume.colores
    Column(
        Modifier
            .padding(top = 8.dp, end = 12.dp)
            .fillMaxWidth()
            .clip(Radios.md)
            .background(c.ambarFondo)
            .padding(10.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Text(FALTA_CONFIRMAR_MEDIDA, style = MaterialTheme.typography.labelLarge, color = c.ambarTexto)
        Text(PREGUNTA_HOJA_VANO, style = MaterialTheme.typography.bodySmall, color = c.ambarTexto)
        Text(AYUDA_HOJA_VANO, style = MaterialTheme.typography.bodySmall, color = c.tintaSuave)
        if (!editable) {
            Text(MEDIDA_NO_ESPECIFICADA, style = MaterialTheme.typography.bodySmall, color = c.tintaSuave)
            return@Column
        }
        // Cada botón a su ancho: en un teléfono de 360 dp, si no caben juntos, el segundo baja.
        FlowRow(Modifier.padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            BotonSecundario("Medida de hoja", { vm.elegirTipoMedida(listOf(indice), TipoMedida.HOJA) }, habilitado = !ocupado)
            BotonSecundario("Medida de vano", { vm.elegirTipoMedida(listOf(indice), TipoMedida.VANO) }, habilitado = !ocupado)
        }
        TodasHojaVano(q, indice, ocupado, vm)
    }
}

/**
 * «Las 3 puertas pendientes: todas de hoja · todas de vano»: un pedido de obra suele traer todas las puertas medidas
 * igual, así que se confirma una vez para todas (cotizacion-panel.tsx, auditoría 2026-11, N-40).
 */
@Composable
fun TodasHojaVano(q: Cotizacion, indice: Int, ocupado: Boolean, vm: CotizadorViewModel) {
    val pendientes = indicesMedidaSinTipo(q)
    val texto = textoTodasPendientes(pendientes, indice) ?: return
    val c = Neltume.colores
    Text(texto, style = MaterialTheme.typography.bodySmall, color = c.tintaSuave, modifier = Modifier.padding(top = 6.dp))
    Row(verticalAlignment = Alignment.CenterVertically) {
        BotonTexto("todas de hoja", { vm.elegirTipoMedida(pendientes, TipoMedida.HOJA) }, habilitado = !ocupado)
        Text("·", color = c.apagado)
        BotonTexto("todas de vano", { vm.elegirTipoMedida(pendientes, TipoMedida.VANO) }, habilitado = !ocupado)
    }
}
