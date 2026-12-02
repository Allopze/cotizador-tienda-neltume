package cl.puertasneltume.cotizador.cotizar.item

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import cl.puertasneltume.cotizador.cotizar.CotizadorViewModel
import cl.puertasneltume.cotizador.cotizar.DialogoConfirmacion
import cl.puertasneltume.cotizador.diseno.Aviso
import cl.puertasneltume.cotizador.diseno.BotonSecundario
import cl.puertasneltume.cotizador.diseno.BotonTexto
import cl.puertasneltume.cotizador.diseno.Campo
import cl.puertasneltume.cotizador.diseno.CampoPesos
import cl.puertasneltume.cotizador.diseno.ChipFiltro
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.diseno.Rotulo
import cl.puertasneltume.cotizador.diseno.TonoAviso
import cl.puertasneltume.cotizador.nucleo.api.Cambios
import cl.puertasneltume.cotizador.nucleo.modelo.Cotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.Linea
import cl.puertasneltume.cotizador.nucleo.modelo.TipoMedida
import cl.puertasneltume.cotizador.nucleo.reglas.indicesMedidaSinTipo
import cl.puertasneltume.cotizador.nucleo.reglas.pesos

/**
 * Guarda en el momento (los botones del detalle que en la web guardan solos). `cargando` se enciende antes de enviar
 * y se apaga al terminar. Con otra operación en curso no hace nada: `editar` no avisaría y el botón quedaría cargando.
 */
fun CotizadorViewModel.guardarAhora(
    campo: String,
    cambios: Cambios.() -> Unit,
    cargando: (Boolean) -> Unit = {},
    alTerminar: (Boolean) -> Unit = {},
) {
    if (estado.value.ocupado) return
    cargando(true)
    editar(campo, cambios) { ok ->
        cargando(false)
        alTerminar(ok)
    }
}

/** Texto de «Convertir en producto especial» (cotizacion-panel.tsx, auditoría 2026-11, N-19). */
fun textoConvertir(linea: Linea) =
    "¿Esta puerta lleva algo que el catálogo no tiene, como vidrio u otro espesor? Conviértela en producto especial: " +
        "conserva el precio de ${pesos(linea.precioUnitario)} y después cambias el nombre, la descripción o el precio sin que quede pendiente."

/** Una variante que el catálogo no tiene (vidriada, otro espesor): pasa a especial sin perder el precio de partida. */
@Composable
fun BloqueConvertir(linea: Linea, indice: Int, vm: CotizadorViewModel) {
    var convirtiendo by remember { mutableStateOf(false) }
    Aviso(textoConvertir(linea)) {
        BotonSecundario(
            if (convirtiendo) "Convirtiendo…" else "Convertir en producto especial",
            {
                vm.guardarAhora("item.$indice.convertir", { convertirEnEspecial(indice, linea) }, { convirtiendo = it })
            },
            Modifier.padding(top = 8.dp),
            habilitado = !convirtiendo,
        )
    }
}

/** Puerta sin hoja ni vano: «Rectificar si la medida…» y, si la observación aún no lo dice, agregarlo a ella. */
@Composable
fun AvisoRectificar(q: Cotizacion, indice: Int, puedeEditar: Boolean, vm: CotizadorViewModel) {
    if (!avisoRectificar(q, indice)) return
    var guardando by remember { mutableStateOf(false) }
    Aviso(RECTIFICAR_MEDIDA, tono = TonoAviso.ATENCION, accion = if (puedeEditar && ofreceRectificar(q, indice)) ({
        BotonSecundario(
            "Agregar como observación",
            {
                val nueva = observacionConRectificar(q.solicitudes[indice].observaciones)
                vm.guardarAhora("item.$indice.observaciones", { itemTexto(indice, "observaciones", nueva) }, { guardando = it })
            },
            Modifier.padding(top = 8.dp),
            cargando = guardando,
        )
    }) else null)
}

/**
 * Pendiente que el catálogo no tiene: «Cotizar como especial» y, si el modelo es desconocido, «Cotizar como ítem
 * libre». Usan el precio escrito en el campo de precio.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun BloqueCotizarEspecial(q: Cotizacion, indice: Int, precio: String, alError: (String?) -> Unit, vm: CotizadorViewModel) {
    var guardando by remember { mutableStateOf<String?>(null) }
    fun cotizar(libre: Boolean) {
        val accion = cotizarComo(q, indice, precio, libre)
        alError(accion.error)
        val cambios = accion.cambios ?: return
        val campo = if (libre) "libre" else "especial"
        vm.guardarAhora("item.$indice.$campo", cambios, { guardando = if (it) campo else null })
    }
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        if (rechazoDe(q, indice)?.tipo == "medida_no_disponible")
            Text(AYUDA_MEDIDA_NO_DISPONIBLE, style = MaterialTheme.typography.bodySmall, color = Neltume.colores.apagado)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            BotonSecundario("Cotizar como especial", { cotizar(false) }, cargando = guardando == "especial", habilitado = guardando == null)
            if (puedeCotizarLibre(q, indice, true))
                BotonSecundario("Cotizar como ítem libre", { cotizar(true) }, cargando = guardando == "libre", habilitado = guardando == null)
        }
    }
}

/** «Usar la ganancia de la cotización / estándar»: la línea vuelve a la ganancia por defecto. */
@Composable
fun BotonVolverGanancia(q: Cotizacion, indice: Int, vm: CotizadorViewModel) {
    var guardando by remember { mutableStateOf(false) }
    BotonSecundario(
        textoVolverGanancia(q),
        { vm.guardarAhora("item.$indice.margen", { itemNumero(indice, "margen", null) }, { guardando = it }) },
        cargando = guardando,
    )
}

/**
 * Descuento especial de la línea (descuento-item.tsx): porcentaje o monto por unidad. Cambiar el tipo muestra lo
 * guardado de ese tipo; vacío no quita nada: lo quita «Quitar descuento».
 */
@Composable
fun BloqueDescuento(
    q: Cotizacion,
    indice: Int,
    linea: Linea?,
    tipo: String,
    valor: String,
    error: String?,
    alTipo: (String) -> Unit,
    alValor: (String) -> Unit,
    vm: CotizadorViewModel,
) {
    val guardado = q.solicitudes[indice].descuento
    var quitando by remember { mutableStateOf(false) }
    Rotulo("Tipo de descuento especial")
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        ChipFiltro("Porcentaje (%)", tipo == "porcentaje", { alTipo("porcentaje") })
        ChipFiltro("Monto por unidad ($)", tipo == "monto", { alTipo("monto") })
    }
    if (tipo == "porcentaje") Campo(valor, alValor, "Descuento especial", error = error, teclado = KeyboardType.Decimal, sufijo = "%")
    else CampoPesos(valor, alValor, "Descuento especial", error = error)
    linea?.let { Text(resumenDescuento(it), style = MaterialTheme.typography.bodySmall, color = Neltume.colores.apagado) }
    if (guardado != null) BotonSecundario(
        "Quitar descuento",
        { vm.guardarAhora("item.$indice.descuento", { descuentoItem(indice, null) }, { quitando = it }) },
        cargando = quitando,
    )
}

/** «Quitar ítem» pide confirmación, como la web (cotizador.tsx). */
@Composable
fun DialogoQuitarItem(q: Cotizacion, indice: Int, responder: (Boolean) -> Unit) =
    DialogoConfirmacion(TITULO_QUITAR, mensajeQuitar(q, indice), TITULO_QUITAR, peligro = true, responder = responder)

/**
 * «Las 3 puertas pendientes: todas de hoja · todas de vano»: un pedido de obra suele traer todas las puertas medidas
 * igual, así que se confirma una vez para todas (cotizacion-panel.tsx, auditoría 2026-11, N-40).
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun TodasHojaVano(q: Cotizacion, indice: Int, ocupado: Boolean, vm: CotizadorViewModel) {
    val pendientes = indicesMedidaSinTipo(q)
    val texto = textoTodasPendientes(pendientes, indice) ?: return
    fun elegir(tipo: TipoMedida) = vm.guardarAhora("item.$indice.tipoMedida", { pendientes.forEach { tipoMedida(it, tipo) } })
    FlowRow(verticalArrangement = Arrangement.Center) {
        Text(texto, style = MaterialTheme.typography.bodySmall, color = Neltume.colores.tintaSuave, modifier = Modifier.align(Alignment.CenterVertically))
        BotonTexto("todas de hoja", { elegir(TipoMedida.HOJA) }, habilitado = !ocupado)
        Text("·", color = Neltume.colores.apagado, modifier = Modifier.align(Alignment.CenterVertically))
        BotonTexto("todas de vano", { elegir(TipoMedida.VANO) }, habilitado = !ocupado)
    }
}
