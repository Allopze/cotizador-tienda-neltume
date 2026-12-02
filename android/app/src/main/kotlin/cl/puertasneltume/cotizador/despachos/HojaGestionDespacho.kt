package cl.puertasneltume.cotizador.despachos

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import cl.puertasneltume.cotizador.comun.Avisos
import cl.puertasneltume.cotizador.comun.HostAvisos
import cl.puertasneltume.cotizador.comun.LocalAvisos
import cl.puertasneltume.cotizador.comun.LocalNavegador
import cl.puertasneltume.cotizador.cotizar.ListaTransportistas
import cl.puertasneltume.cotizador.cotizar.SeccionPlegable
import cl.puertasneltume.cotizador.cotizar.operacion.DialogoRetroceso
import cl.puertasneltume.cotizador.diseno.BotonIcono
import cl.puertasneltume.cotizador.diseno.BotonPrincipal
import cl.puertasneltume.cotizador.diseno.BotonSecundario
import cl.puertasneltume.cotizador.diseno.BotonTexto
import cl.puertasneltume.cotizador.diseno.Divisor
import cl.puertasneltume.cotizador.diseno.Iconos
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.diseno.TituloSeccion
import cl.puertasneltume.cotizador.historial.ListaActividad
import cl.puertasneltume.cotizador.nucleo.api.Acciones
import cl.puertasneltume.cotizador.nucleo.modelo.AccionDespacho
import cl.puertasneltume.cotizador.nucleo.modelo.FilaDespacho
import cl.puertasneltume.cotizador.nucleo.reglas.SIN_CLIENTE
import cl.puertasneltume.cotizador.nucleo.reglas.retrocesoOperativo

/** Título de cada bloque de la ficha («Etapa», «Despacho», «Facturación»…). */
@Composable
internal fun TituloBloque(texto: String) {
    Text(texto, Modifier.semantics { heading() }, style = MaterialTheme.typography.titleMedium, color = Neltume.colores.tinta)
}

/**
 * La ficha de un pedido (hoja inferior al tocar la tarjeta): la etapa con una sola acción principal —la que manda el
 * servidor en `etapa.accion`— y «Volver al paso anterior»; el despacho y su logística; la facturación; las notas de
 * pedido con su PDF; los comentarios internos y «Abrir cotización». Los avisos se ven dentro de la hoja.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HojaGestionDespacho(f: FilaDespacho, e: EstadoDespachos, vm: DespachosViewModel, transportistas: ListaTransportistas) {
    val c = Neltume.colores
    val navegador = LocalNavegador.current
    val alcance = rememberCoroutineScope()
    val avisos = remember { Avisos(alcance) }
    val avisar: (String, Boolean) -> Unit = { texto, error -> avisos.mostrar(texto, largo = error) }
    var confirmar by remember { mutableStateOf<Confirmacion?>(null) }
    var registrar by remember { mutableStateOf<AccionDespacho?>(null) }
    var retroceder by remember { mutableStateOf(false) }
    val q = e.detalle?.cotizacion?.takeIf { it.id == f.id }
    val previo = q?.let { retrocesoOperativo(it) }

    fun principal(a: AccionDespacho) {
        val enviar = { vm.accion({ Acciones.operacion(it.id, it.actualizada, a.paso, a.fabrica) }, avisar) }
        when {
            // El pago se registra en la cotización, como «Abrir cotización» desde el historial; la ficha sigue abierta.
            a.paso == "pago" -> navegador.abrirCotizacion(f.id)
            a.paso == "despachada" -> registrar = a
            a.titulo != null -> confirmar = Confirmacion(a.titulo!!, a.confirmacion ?: "", a.etiqueta, enviar)
            else -> enviar()
        }
    }

    ModalBottomSheet(vm::cerrar, sheetState = rememberModalBottomSheetState(true), containerColor = c.superficie) {
        CompositionLocalProvider(LocalAvisos provides avisos) {
            Box {
                ContenidoFicha(f, e, vm, transportistas, avisar, ::principal, previo != null) { retroceder = true }
                HostAvisos(avisos, Modifier.align(Alignment.BottomCenter).padding(bottom = 8.dp))
            }
        }
    }
    confirmar?.let { DialogoConfirmar(it) { confirmar = null } }
    registrar?.let { a ->
        DialogoRegistrarDespacho(f, transportistas, { registrar = null }) { datos ->
            registrar = null
            val d = f.despacho
            // El transportista escrito se guarda con el mismo paso si cambió (la dirección y lo demás se conservan).
            val despacho = if (datos.transportista != d.transporte?.trim())
                Acciones.despachoJson(d.direccion, datos.transportista, d.entregaComprometida, d.destino) else null
            confirmar = Confirmacion(
                a.titulo ?: a.etiqueta,
                confirmacionConTransportista(a.confirmacion ?: "", datos.transportista),
                a.etiqueta,
            ) {
                vm.accion(
                    { Acciones.operacion(it.id, it.actualizada, "despachada", despacho = despacho, fecha = datos.fecha, guia = datos.guia, seguimiento = datos.seguimiento) },
                    avisar,
                )
            }
        }
    }
    if (retroceder && previo != null) DialogoRetroceso(previo.desde, previo.hasta, { retroceder = false }) { motivo ->
        retroceder = false
        vm.accion({ Acciones.retrocederOperacion(it.id, it.actualizada, motivo) }, avisar)
    }
}

/** El contenido de la ficha, sin la hoja (las capturas lo dibujan entero). */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ContenidoFicha(
    f: FilaDespacho,
    e: EstadoDespachos,
    vm: DespachosViewModel,
    transportistas: ListaTransportistas,
    avisar: (String, Boolean) -> Unit,
    principal: (AccionDespacho) -> Unit,
    puedeRetroceder: Boolean,
    retroceder: () -> Unit,
) {
    val navegador = LocalNavegador.current
    val q = e.detalle?.cotizacion?.takeIf { it.id == f.id }
    Column(
        Modifier.fillMaxWidth().imePadding().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).navigationBarsPadding().padding(bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            TituloSeccion(tituloPedido(f.numero), Modifier.weight(1f), detalle = f.cliente.nombre?.takeIf { it.isNotBlank() } ?: SIN_CLIENTE)
            BotonIcono(Iconos.Cerrar, "Cerrar", vm::cerrar)
        }
        TituloBloque("Etapa")
        PasosEtapa(f.etapa)
        // Los indicadores del pedido bajo la etapa, como en el panel de la web.
        if (f.etapa.indicadores.isNotEmpty()) FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            f.etapa.indicadores.forEach { ChipIndicador(it) }
        }
        f.etapa.accion?.let { a ->
            BotonPrincipal(a.etiqueta, { principal(a) }, Modifier.fillMaxWidth(), cargando = e.ocupado)
        }
        if (puedeRetroceder) BotonTexto("Volver al paso anterior", retroceder, icono = Iconos.Volver, habilitado = !e.ocupado)
        Divisor()
        FichaDespacho(f, q, e.ocupado, vm, transportistas, avisar)
        Divisor()
        FichaFacturacion(f, q, e.ocupado, vm, avisar)
        Divisor()
        FichaNotas(f)
        Divisor()
        FichaComentarios(f, q, e.ocupado, vm, avisar)
        BotonSecundario("Abrir cotización", {
            vm.cerrar()
            navegador.abrirCotizacion(f.id)
        }, Modifier.fillMaxWidth(), icono = Iconos.Externo)
        // «Actividad» plegada al final, como en la web: los eventos del detalle que la ficha ya leyó.
        if (q != null) SeccionPlegable("Actividad", "", Iconos.Reloj) { ListaActividad(e.detalle?.eventos, null) }
    }
}
