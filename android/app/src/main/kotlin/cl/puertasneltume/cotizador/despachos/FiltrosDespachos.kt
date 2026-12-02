package cl.puertasneltume.cotizador.despachos

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import cl.puertasneltume.cotizador.cotizar.ListaTransportistas
import cl.puertasneltume.cotizador.cotizar.SelectorFecha
import cl.puertasneltume.cotizador.cotizar.maximoFechaProgramada
import cl.puertasneltume.cotizador.diseno.Aviso
import cl.puertasneltume.cotizador.diseno.BotonPrincipal
import cl.puertasneltume.cotizador.diseno.BotonSecundario
import cl.puertasneltume.cotizador.diseno.BotonTexto
import cl.puertasneltume.cotizador.diseno.Campo
import cl.puertasneltume.cotizador.diseno.ChipFiltro
import cl.puertasneltume.cotizador.diseno.Iconos
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.diseno.Rotulo
import cl.puertasneltume.cotizador.diseno.TituloSeccion
import cl.puertasneltume.cotizador.diseno.TonoAviso
import cl.puertasneltume.cotizador.nucleo.modelo.EtapaFiltro
import cl.puertasneltume.cotizador.nucleo.reglas.FABRICAS
import cl.puertasneltume.cotizador.nucleo.reglas.Fechas
import cl.puertasneltume.cotizador.nucleo.reglas.nombreFabrica

/** Chips de etapa con su conteo («Producción 3») y «Ver completados», en una fila que se desliza. */
@Composable
fun ChipsEtapa(e: EstadoDespachos, vm: DespachosViewModel, modifier: Modifier = Modifier) {
    LazyRow(modifier.testTag("chips-etapa"), contentPadding = PaddingValues(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        items(EtapaFiltro.entries) { etapa ->
            ChipFiltro(etapa.etiqueta, etapa in e.filtros.etapa, { vm.alternarEtapa(etapa) }, contador = e.conteos[etapa] ?: 0)
        }
        item {
            ChipFiltro("Ver completados", e.filtros.completados, { vm.cambiar { it.copy(completados = !it.completados) } })
        }
    }
}

/**
 * Filtros de Despachos (los mismos de la web): fábrica, transportista (con los de Ajustes → Negocio como sugerencia),
 * rango de fecha programada, «Atrasados», «Sin guía», «Por facturar» y el orden. Cada cambio relee el listado.
 */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun HojaFiltrosDespachos(e: EstadoDespachos, vm: DespachosViewModel, transportistas: ListaTransportistas, alCerrar: () -> Unit) {
    val c = Neltume.colores
    val f = e.filtros
    var calendario by remember { mutableStateOf<String?>(null) }
    var transportista by remember { mutableStateOf(f.transportista ?: "") }
    ModalBottomSheet(alCerrar, sheetState = rememberModalBottomSheetState(true), containerColor = c.superficie) {
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).navigationBarsPadding().padding(bottom = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            TituloSeccion("Filtros")
            Rotulo("Fábrica")
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                ChipFiltro("Todas", f.fabrica == null, { vm.cambiar { it.copy(fabrica = null) } })
                FABRICAS.forEach { fab ->
                    ChipFiltro(nombreFabrica.getValue(fab), f.fabrica == fab, { vm.cambiar { it.copy(fabrica = if (it.fabrica == fab) null else fab) } })
                }
            }
            Rotulo("Transportista")
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                ChipFiltro("Todos", f.transportista.isNullOrBlank(), { transportista = ""; vm.cambiar { it.copy(transportista = null) } })
                transportistas.opciones.forEach { t ->
                    val elegido = f.transportista.equals(t, ignoreCase = true)
                    ChipFiltro(t, elegido, {
                        transportista = if (elegido) "" else t
                        vm.cambiar { it.copy(transportista = if (elegido) null else t) }
                    })
                }
            }
            Campo(
                transportista,
                { texto -> transportista = texto; vm.cambiar(300) { it.copy(transportista = texto.trim().ifEmpty { null }) } },
                "Transportista",
                largoMaximo = 120,
            )
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                BotonSecundario(f.desde?.let { "Programada desde ${Fechas.chilena(it)}" } ?: "Programada desde", { calendario = "desde" }, Modifier.fillMaxWidth(), icono = Iconos.Calendario)
                BotonSecundario(f.hasta?.let { "Programada hasta ${Fechas.chilena(it)}" } ?: "Programada hasta", { calendario = "hasta" }, Modifier.fillMaxWidth(), icono = Iconos.Calendario)
            }
            if (f.desde != null && f.hasta != null && f.desde!! > f.hasta!!)
                Aviso("La fecha «Programada desde» es posterior a «Programada hasta»: corrige el rango para ver resultados.", tono = TonoAviso.PELIGRO)
            if (f.desde != null || f.hasta != null) BotonTexto("Quitar fechas", { vm.cambiar { it.copy(desde = null, hasta = null) } })
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                ChipFiltro("Atrasados", f.atrasados, { vm.cambiar { it.copy(atrasados = !it.atrasados) } })
                ChipFiltro("Sin guía", f.sinGuia, { vm.cambiar { it.copy(sinGuia = !it.sinGuia) } })
                ChipFiltro("Por facturar", f.porFacturar, { vm.cambiar { it.copy(porFacturar = !it.porFacturar) } })
                ChipFiltro("Ver completados", f.completados, { vm.cambiar { it.copy(completados = !it.completados) } })
            }
            Rotulo("Orden")
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                ORDENES.forEach { (clave, columna) ->
                    val flecha = when (f.orden) {
                        clave -> " ↑"
                        "-$clave" -> " ↓"
                        else -> ""
                    }
                    ChipFiltro(
                        "$columna$flecha",
                        flecha.isNotEmpty(),
                        { vm.cambiar { it.copy(orden = siguienteOrden(it.orden, clave)) } },
                        Modifier.semantics { contentDescription = "Ordenar por $columna" },
                    )
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                // Como la web: «Limpiar filtros» solo aparece con algún filtro puesto.
                if (f.activos) BotonSecundario("Limpiar filtros", { transportista = ""; vm.limpiar(); alCerrar() }, Modifier.weight(1f))
                BotonPrincipal("Cerrar", alCerrar, Modifier.weight(1f))
            }
        }
    }
    calendario?.let { cual ->
        // Sin límite inferior (una fecha pasada marca el atraso); como máximo, un año desde hoy.
        val hoy = Fechas.hoy()
        val maximo = maximoFechaProgramada()
        val (actual, min, max) = if (cual == "desde") Triple(f.desde ?: f.hasta?.let { minOf(it, hoy) } ?: hoy, null, f.hasta ?: maximo)
        else Triple(f.hasta ?: f.desde?.let { maxOf(it, hoy) } ?: hoy, f.desde, maximo)
        SelectorFecha(actual, min, max, { calendario = null }) { fecha ->
            vm.cambiar { if (cual == "desde") it.copy(desde = fecha) else it.copy(hasta = fecha) }
            calendario = null
        }
    }
}
