package cl.puertasneltume.cotizador.cotizar

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import cl.puertasneltume.cotizador.cotizar.item.AvisoRectificar
import cl.puertasneltume.cotizador.cotizar.item.BloqueConvertir
import cl.puertasneltume.cotizador.cotizar.item.BloqueCotizarEspecial
import cl.puertasneltume.cotizador.cotizar.item.BloqueDescuento
import cl.puertasneltume.cotizador.cotizar.item.BotonVolverGanancia
import cl.puertasneltume.cotizador.cotizar.item.PreguntasDelItem
import cl.puertasneltume.cotizador.cotizar.item.camposIniciales
import cl.puertasneltume.cotizador.cotizar.item.camposSinGuardar
import cl.puertasneltume.cotizador.cotizar.panel.SinGuardar
import cl.puertasneltume.cotizador.cotizar.item.guardarAhora
import cl.puertasneltume.cotizador.cotizar.item.prepararCambios
import cl.puertasneltume.cotizador.cotizar.item.puedeCotizarEspecial
import cl.puertasneltume.cotizador.cotizar.item.rebasar
import cl.puertasneltume.cotizador.cotizar.item.rechazoDe
import cl.puertasneltume.cotizador.cotizar.item.textoDescuentoGuardado
import cl.puertasneltume.cotizador.cotizar.item.textoGananciaAplicada
import cl.puertasneltume.cotizador.diseno.Aviso
import cl.puertasneltume.cotizador.diseno.BotonPrincipal
import cl.puertasneltume.cotizador.diseno.BotonSecundario
import cl.puertasneltume.cotizador.diseno.Campo
import cl.puertasneltume.cotizador.diseno.CampoPesos
import cl.puertasneltume.cotizador.diseno.ChipFiltro
import cl.puertasneltume.cotizador.diseno.Divisor
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.diseno.Rotulo
import cl.puertasneltume.cotizador.diseno.TituloSeccion
import cl.puertasneltume.cotizador.diseno.TonoAviso
import cl.puertasneltume.cotizador.nucleo.modelo.Cotizacion
import cl.puertasneltume.cotizador.nucleo.reglas.Limites
import cl.puertasneltume.cotizador.nucleo.reglas.esLibre
import cl.puertasneltume.cotizador.nucleo.reglas.familiaItem
import cl.puertasneltume.cotizador.nucleo.reglas.pesos

private val FAMILIAS_ESPECIAL = listOf("PUERTA" to "Puerta", "MARCO" to "Marco", "MOLDURA" to "Moldura", "PIEZAS_T" to "Pieza T", "OTRO" to "Ítem libre")

/**
 * Detalle de un ítem («Editar detalles» en la web). Se edita todo y se guarda de una vez («Guardar cambios»): solo
 * los campos que se tocaron, como la web, que guarda campo por campo. Con la nota de pedido generada, solo lo que
 * admite «Corregir pedido»: cantidad, medidas, hoja o vano, descripción y observación.
 */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun HojaDetalleItem(q: Cotizacion, v: VistaItem, editable: Boolean, corregible: Boolean, ocultarCostos: Boolean, vm: CotizadorViewModel, alCerrar: () -> Unit) {
    val c = Neltume.colores
    val i = v.indice
    val s = v.solicitud
    val l = v.linea
    val familia = familiaItem(s, l?.producto?.familia, rechazoDe(q, i))
    val esPuerta = familia == "PUERTA"
    val libre = esLibre(s)
    val especial = s.personalizado != null
    val soloPedido = !editable && corregible
    val puedeEditar = editable || corregible

    val iniciales = camposIniciales(q, i)
    var base by remember { mutableStateOf(iniciales) }
    var f by remember { mutableStateOf(iniciales) }
    // Lo que cambia en el servidor con el detalle abierto llega a los campos que no se tocaron.
    LaunchedEffect(iniciales) {
        if (iniciales != base) {
            f = rebasar(f, base, iniciales)
            base = iniciales
        }
    }
    var errores by remember { mutableStateOf(mapOf<String, String>()) }
    var guardando by remember { mutableStateOf(false) }
    // Lo escrito sin guardar cuenta en el aviso del diálogo de emitir, como en la web.
    SinGuardar("item.$i", camposSinGuardar(base, f))

    fun guardar() {
        val p = prepararCambios(q, i, base, f, soloPedido, ocultarCostos)
        errores = p.errores
        if (p.errores.isNotEmpty()) return
        if (p.vacio) return alCerrar()
        vm.guardarAhora("detalle.$i", p.cambios, { guardando = it }) { ok -> if (ok) alCerrar() }
    }

    val estado = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ModalBottomSheet(alCerrar, sheetState = estado, containerColor = c.superficie) {
        Column(
            Modifier
                .fillMaxWidth()
                .imePadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
                .navigationBarsPadding()
                .padding(bottom = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            TituloSeccion("Ítem ${i + 1}", detalle = nombreItem(v, q))
            if (soloPedido) Aviso(
                "Corregir pedido: el cambio vuelve a generar la cotización y la nota de pedido, y la fábrica recibe la revisión. Solo se corrigen la cantidad, las medidas, hoja o vano, la descripción y la observación.",
                tono = TonoAviso.ATENCION,
            )
            if (!puedeEditar) Aviso("Esta cotización no admite cambios en sus ítems.")
            PreguntasDelItem(q, i, editable, vm)
            AvisoRectificar(q, i, puedeEditar, vm)
            Column {
                Text("Datos del producto", style = MaterialTheme.typography.titleSmall, color = c.tinta)
                if (l != null && !especial && !ocultarCostos) Text(
                    "Costo de fábrica ${pesos(l.precioFabrica ?: l.producto.precioNeto)} · Precio al cliente ${pesos(l.precioCliente ?: l.precioUnitario)}",
                    style = MaterialTheme.typography.bodySmall,
                    color = c.apagado,
                )
            }
            if (l != null && !especial && !libre && editable) BloqueConvertir(l, i, vm)
            Campo(f.descripcion, { f = f.copy(descripcion = it) }, "Descripción para el documento", error = errores["descripcion"], habilitado = puedeEditar, lineas = 2, ayuda = "Vacía usa el nombre del producto con las medidas pedidas.", largoMaximo = 300)
            Campo(f.modelo, { f = f.copy(modelo = it) }, if (especial) "Nombre del producto" else "Modelo", error = errores["modelo"], habilitado = editable, mayusculas = KeyboardCapitalization.Words, largoMaximo = 300)
            if (!libre) Campo(f.madera, { f = f.copy(madera = it) }, "Madera", error = errores["madera"], habilitado = editable, mayusculas = KeyboardCapitalization.Words, largoMaximo = 300)
            Campo(f.cantidad, { f = f.copy(cantidad = it.filter(Char::isDigit)) }, "Cantidad", teclado = KeyboardType.Number, error = errores["cantidad"], habilitado = puedeEditar)
            if (!libre) {
                if (esPuerta) Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Campo(f.ancho, { f = f.copy(ancho = it) }, "Ancho", Modifier.weight(1f), error = errores["ancho"], teclado = KeyboardType.Decimal, sufijo = "m", habilitado = puedeEditar, ayuda = "0,80 · 80 cm · 800 mm")
                    Campo(f.alto, { f = f.copy(alto = it) }, "Alto", Modifier.weight(1f), error = errores["alto"], teclado = KeyboardType.Decimal, sufijo = "m", habilitado = puedeEditar, ayuda = "2,10 · 210 cm")
                } else Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Campo(f.medida, { f = f.copy(medida = it) }, "Escuadría", Modifier.weight(1f), habilitado = puedeEditar, ayuda = "Grosor por ancho: 2x4", mayusculas = KeyboardCapitalization.Characters)
                    Campo(f.alto, { f = f.copy(alto = it) }, "Largo", Modifier.weight(1f), error = errores["alto"], teclado = KeyboardType.Decimal, sufijo = "m", habilitado = puedeEditar, ayuda = "Hasta 6 m")
                }
                if (esPuerta) Column {
                    Rotulo("La medida corresponde a")
                    Spacer(Modifier.height(6.dp))
                    HojaVano(f.tipo, puedeEditar) { f = f.copy(tipo = it) }
                }
            }
            Campo(f.observaciones, { f = f.copy(observaciones = it) }, "Observación del producto", lineas = 2, habilitado = puedeEditar, largoMaximo = Limites.LARGO_OBSERVACION_ITEM, ayuda = "Va a la cotización y a la nota de pedido.")
            if (editable) {
                Divisor()
                TituloSeccion("Precio")
                CampoPesos(f.precio, { f = f.copy(precio = it) }, if (especial) "Precio unitario (sin IVA)" else "Precio unitario fijado a mano", error = errores["precio"], ayuda = if (especial) null else "Vacío usa el precio del catálogo${l?.let { " (${pesos(it.precioCliente ?: it.precioUnitario)})" } ?: ""}.")
                if (especial && !libre && !ocultarCostos) CampoPesos(f.costo, { f = f.copy(costo = it) }, "Costo de fábrica (nota de pedido)", error = errores["costo"], ayuda = "Sin él, la línea va «Por definir» en la nota de pedido.")
                if (l != null && !ocultarCostos && !especial) {
                    Campo(f.ganancia, { f = f.copy(ganancia = it) }, "Ganancia de la línea (%)", error = errores["ganancia"], teclado = KeyboardType.Decimal, ayuda = textoGananciaAplicada(q, l))
                    if (l.margenPersonalizado) BotonVolverGanancia(q, i, vm)
                }
                if (l != null || s.descuento != null) BloqueDescuento(
                    q, i, l, f.descTipo, f.descValor, errores["descuento"],
                    alTipo = { t -> f = f.copy(descTipo = t, descValor = textoDescuentoGuardado(s.descuento, t)) },
                    alValor = { f = f.copy(descValor = it) },
                    vm = vm,
                )
                if (especial) {
                    Rotulo("Tipo de producto especial")
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        FAMILIAS_ESPECIAL.forEach { (clave, nombre) -> ChipFiltro(nombre, f.familiaEspecial == clave, { f = f.copy(familiaEspecial = clave) }) }
                    }
                } else if (puedeCotizarEspecial(q, i, editable)) {
                    BloqueCotizarEspecial(q, i, f.precio, { e -> errores = errores - "precio" + listOfNotNull(e?.let { "precio" to it }) }, vm)
                }
            }
            if (puedeEditar) Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                BotonSecundario("Cancelar", alCerrar, Modifier.weight(1f))
                BotonPrincipal("Guardar cambios", ::guardar, Modifier.weight(1f), cargando = guardando)
            } else BotonSecundario("Cerrar", alCerrar, Modifier.fillMaxWidth())
            Spacer(Modifier.width(1.dp))
        }
    }
}
