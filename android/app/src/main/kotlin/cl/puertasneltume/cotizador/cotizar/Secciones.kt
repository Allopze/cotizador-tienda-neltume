package cl.puertasneltume.cotizador.cotizar

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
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
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import cl.puertasneltume.cotizador.comun.LocalAvisos
import cl.puertasneltume.cotizador.comun.LocalContenedor
import cl.puertasneltume.cotizador.comun.LocalNavegador
import cl.puertasneltume.cotizador.diseno.BotonPrincipal
import cl.puertasneltume.cotizador.diseno.BotonSecundario
import cl.puertasneltume.cotizador.diseno.BotonTexto
import cl.puertasneltume.cotizador.diseno.Campo
import cl.puertasneltume.cotizador.diseno.Divisor
import cl.puertasneltume.cotizador.diseno.Iconos
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.diseno.Radios
import cl.puertasneltume.cotizador.diseno.Rotulo
import cl.puertasneltume.cotizador.cotizar.panel.SinGuardar
import cl.puertasneltume.cotizador.navegacion.Ruta
import cl.puertasneltume.cotizador.nucleo.api.Acciones
import cl.puertasneltume.cotizador.nucleo.api.FalloApi
import cl.puertasneltume.cotizador.nucleo.api.texto
import cl.puertasneltume.cotizador.nucleo.modelo.CampoCliente
import cl.puertasneltume.cotizador.nucleo.modelo.ClienteRegistrado
import cl.puertasneltume.cotizador.nucleo.modelo.Cotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.Despacho
import cl.puertasneltume.cotizador.nucleo.modelo.EstadoCotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.EstadoOperativo
import cl.puertasneltume.cotizador.nucleo.reglas.ETIQUETA_CAMPO
import cl.puertasneltume.cotizador.nucleo.reglas.despachoEditable
import cl.puertasneltume.cotizador.nucleo.reglas.exigeReceptor
import cl.puertasneltume.cotizador.nucleo.reglas.jsTexto
import cl.puertasneltume.cotizador.nucleo.reglas.leerPorcentajeConSigno
import cl.puertasneltume.cotizador.nucleo.reglas.errorMargenTexto
import cl.puertasneltume.cotizador.nucleo.reglas.margenAPorcentaje
import cl.puertasneltume.cotizador.nucleo.reglas.muestraReceptor
import cl.puertasneltume.cotizador.nucleo.reglas.pct
import cl.puertasneltume.cotizador.nucleo.reglas.pesos
import cl.puertasneltume.cotizador.nucleo.reglas.porcentajeAMargen
import cl.puertasneltume.cotizador.nucleo.reglas.sinTransportista
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** Cliente, despacho, observaciones y ganancia especial: plegadas, con su resumen a la vista. */
@Composable
fun Secciones(q: Cotizacion, editable: Boolean, ocultarCostos: Boolean, e: EstadoCotizador, vm: CotizadorViewModel, pedidoDespacho: Int = 0) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        SeccionCliente(q, editable, e, vm)
        if (editable || despachoEditable(q) || q.despacho != null) SeccionDespacho(q, editable, e, vm, pedidoDespacho)
        if (editable || !q.observaciones.isNullOrBlank()) SeccionObservaciones(q, editable, e, vm)
        if (!ocultarCostos && (editable || q.margenCotizacion != null)) SeccionGanancia(q, editable, e, vm)
    }
}

// --- Cliente --------------------------------------------------------------------------------------------------

@Composable
private fun SeccionCliente(q: Cotizacion, editable: Boolean, e: EstadoCotizador, vm: CotizadorViewModel) {
    val c = Neltume.colores
    val contenedor = LocalContenedor.current
    val avisos = LocalAvisos.current
    val navegador = LocalNavegador.current
    val alcance = rememberCoroutineScope()
    val cl = q.cliente
    val resumen = listOfNotNull(cl.nombre, cl.rut, cl.comuna, cl.telefono).joinToString(" · ").ifEmpty { "Sin datos del cliente (son opcionales)" }
    var valores by remember(q.id, q.actualizada) { mutableStateOf(CampoCliente.entries.associateWith { cl.valor(it) ?: "" }) }
    var sugerencias by remember { mutableStateOf<List<cl.puertasneltume.cotizador.nucleo.modelo.ClienteDirectorio>>(emptyList()) }
    var buscar by remember { mutableStateOf<String?>(null) }
    var registrado by remember(q.cliente.rut) { mutableStateOf<ClienteRegistrado?>(null) }

    LaunchedEffect(buscar) {
        val texto = buscar ?: return@LaunchedEffect
        if (texto.trim().length < 2) {
            sugerencias = emptyList()
            return@LaunchedEffect
        }
        delay(300)
        sugerencias = runCatching { contenedor.api.sugerirClientes(texto, q.id) }.getOrDefault(emptyList()).take(6)
    }
    LaunchedEffect(q.cliente.rut) {
        registrado = q.cliente.rut?.let { rut -> runCatching { contenedor.api.clientePorRut(rut) }.getOrNull() }
    }

    SinGuardar("cliente", if (editable) CampoCliente.entries.count { (valores.getValue(it).trim().ifEmpty { null }) != cl.valor(it) } else 0)
    SeccionPlegable("Cliente y facturación", resumen, Iconos.Usuario) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            ETIQUETA_CAMPO.forEach { (campo, etiqueta) ->
                Campo(
                    valores.getValue(campo),
                    { nuevo ->
                        valores = valores + (campo to nuevo)
                        if (campo == CampoCliente.NOMBRE || campo == CampoCliente.RUT) buscar = nuevo
                    },
                    etiqueta,
                    habilitado = editable && !e.ocupado,
                    teclado = if (campo == CampoCliente.TELEFONO) KeyboardType.Phone else KeyboardType.Text,
                    mayusculas = if (campo == CampoCliente.RUT) KeyboardCapitalization.Characters else KeyboardCapitalization.Words,
                    largoMaximo = 300,
                )
                if ((campo == CampoCliente.NOMBRE || campo == CampoCliente.RUT) && sugerencias.isNotEmpty() && buscar == valores[campo])
                    Sugerencias(sugerencias) { s ->
                        valores = valores + mapOf(
                            CampoCliente.NOMBRE to (s.nombre ?: ""),
                            CampoCliente.RUT to (s.rut ?: ""),
                            CampoCliente.GIRO to (s.giro ?: ""),
                            CampoCliente.TELEFONO to (s.telefono ?: ""),
                            CampoCliente.DIRECCION to (s.direccion ?: ""),
                            CampoCliente.COMUNA to (s.comuna ?: ""),
                        )
                        sugerencias = emptyList()
                        buscar = null
                    }
            }
            if (editable) {
                val cambiados = CampoCliente.entries.filter { (valores.getValue(it).trim().ifEmpty { null }) != cl.valor(it) }
                BotonPrincipal(
                    "Guardar cliente",
                    { vm.editar("cliente", { cambiados.forEach { cliente(it.clave, valores.getValue(it)) } }) },
                    Modifier.fillMaxWidth(),
                    habilitado = cambiados.isNotEmpty() && !e.ocupado,
                    cargando = e.guardando == "cliente",
                )
            }
            if (registrado != null) BotonTexto("Ver en Clientes", { navegador.empujar(Ruta.Clientes) }, icono = Iconos.Clientes)
            else if (!cl.nombre.isNullOrBlank()) BotonTexto("Guardar como cliente frecuente", {
                alcance.launch {
                    try {
                        registrado = contenedor.api.crearCliente(buildJsonObject {
                            put("nombre", cl.nombre)
                            put("rut", cl.rut)
                            put("giro", cl.giro)
                            put("telefono", cl.telefono)
                            put("direccion", cl.direccion)
                            put("comuna", cl.comuna)
                        })
                        avisos.mostrar("Cliente guardado en Clientes.")
                    } catch (x: FalloApi) {
                        if (x.codigo == "rut_duplicado") avisos.mostrar(x.message ?: "", "Abrir ficha existente", largo = true) { navegador.empujar(Ruta.Clientes) }
                        else avisos.mostrar(x.message ?: "", largo = true)
                    }
                }
            }, icono = Iconos.Clientes)
        }
    }
}

@Composable
private fun Sugerencias(lista: List<cl.puertasneltume.cotizador.nucleo.modelo.ClienteDirectorio>, elegir: (cl.puertasneltume.cotizador.nucleo.modelo.ClienteDirectorio) -> Unit) {
    val c = Neltume.colores
    Column(Modifier.fillMaxWidth().clip(Radios.lg).border(1.dp, c.linea, Radios.lg).background(c.panel)) {
        Rotulo("Clientes anteriores", Modifier.padding(start = 12.dp, top = 8.dp))
        lista.forEach { s ->
            Column(Modifier.fillMaxWidth().clickable { elegir(s) }.padding(horizontal = 12.dp, vertical = 10.dp)) {
                Text(s.nombre ?: "", style = MaterialTheme.typography.titleSmall, color = c.tinta)
                Text(listOfNotNull(s.rut, s.comuna, s.telefono).joinToString(" · "), style = MaterialTheme.typography.bodySmall, color = c.apagado)
            }
        }
    }
}

// --- Despacho -------------------------------------------------------------------------------------------------

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun SeccionDespacho(q: Cotizacion, editable: Boolean, e: EstadoCotizador, vm: CotizadorViewModel, pedidoAbrir: Int) {
    val d = q.despacho
    val aprobada = q.estado == EstadoCotizacion.APROBADA
    val puedeEditar = (editable || despachoEditable(q)) && !e.ocupado
    val transportistas = rememberTransportistas()
    var destino by remember(q.id, q.actualizada) { mutableStateOf(d?.destino ?: "") }
    var direccion by remember(q.id, q.actualizada) { mutableStateOf(d?.direccion ?: "") }
    var entrega by remember(q.id, q.actualizada) { mutableStateOf(d?.entregaComprometida ?: "") }
    var transporte by remember(q.id, q.actualizada) { mutableStateOf(d?.transporte ?: "") }
    // Quien recibe: solo si hay (o habrá) una nota de Panguipulli, que no se genera sin estos datos.
    val conReceptor = muestraReceptor(q)
    var recibeNombre by remember(q.id, q.actualizada) { mutableStateOf(d?.recibeNombre ?: "") }
    var recibeRut by remember(q.id, q.actualizada) { mutableStateOf(d?.recibeRut ?: "") }
    var recibeTelefono by remember(q.id, q.actualizada) { mutableStateOf(d?.recibeTelefono ?: "") }
    val resumen = listOfNotNull(
        d?.destino,
        d?.transporte?.takeIf { !sinTransportista(it) },
        if (q.flete > 0) "${pesos(q.flete)} sin IVA" else null,
    ).joinToString(" · ").ifEmpty { "Destino, transporte y costo por confirmar" }

    fun guardar() {
        val receptor = if (conReceptor) Acciones.Receptor(recibeNombre, recibeRut, recibeTelefono) else null
        val json = Acciones.despachoJson(direccion, transporte, entrega, destino, receptor)
        if (aprobada) vm.flujo({ Acciones.despacho(it.id, it.actualizada, json) }, "Despacho actualizado.")
        else vm.editar("despacho", { despacho(json) })
    }

    val receptorEditado = if (conReceptor) listOf(recibeNombre to d?.recibeNombre, recibeRut to d?.recibeRut, recibeTelefono to d?.recibeTelefono) else emptyList()
    val sinGuardar = (listOf(destino to d?.destino, direccion to d?.direccion, entrega to d?.entregaComprometida, transporte to d?.transporte) + receptorEditado).count { (a, b) -> a != (b ?: "") }
    SinGuardar("despacho", if (puedeEditar) sinGuardar else 0)
    SeccionPlegable("Despacho", resumen, Iconos.Camion, pedidoAbrir = pedidoAbrir) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Campo(destino, { destino = it }, "Destino", habilitado = puedeEditar, largoMaximo = 300, mayusculas = KeyboardCapitalization.Words)
            Campo(direccion, { direccion = it }, "Dirección de despacho", habilitado = puedeEditar, largoMaximo = 300)
            if (conReceptor) {
                Text("Datos de quien recibe", style = MaterialTheme.typography.titleSmall, color = Neltume.colores.tinta)
                Text(
                    if (q.notas.any { exigeReceptor(it.fabrica) }) "La nota de pedido de Panguipulli ya generada conserva los datos con que se generó."
                    else "Obligatorios para generar la nota de pedido de Panguipulli.",
                    style = MaterialTheme.typography.bodySmall,
                    color = Neltume.colores.apagado,
                )
                Campo(recibeNombre, { recibeNombre = it }, "Nombre completo", habilitado = puedeEditar, largoMaximo = 120, mayusculas = KeyboardCapitalization.Words)
                Campo(recibeRut, { recibeRut = it }, "RUT", habilitado = puedeEditar, largoMaximo = 20)
                Campo(recibeTelefono, { recibeTelefono = it }, "Teléfono", habilitado = puedeEditar, largoMaximo = 30, teclado = KeyboardType.Phone, ayuda = "Celular: +56 9 y 8 dígitos")
            }
            CampoTransportista(transporte, { transporte = it }, transportistas, puedeEditar, clave = q.id)
            Text(
                "Valor de despacho: ${if (q.flete > 0) "${pesos(q.flete)} sin IVA" else "sin flete"}. Se edita en la línea de flete del detalle del pedido.",
                style = MaterialTheme.typography.bodySmall,
                color = Neltume.colores.apagado,
            )
            Campo(entrega, { entrega = it }, "Entrega comprometida", habilitado = puedeEditar, ayuda = "Agregar fecha o compromiso", largoMaximo = 120)
            if (puedeEditar) BotonPrincipal(
                "Guardar despacho",
                ::guardar,
                Modifier.fillMaxWidth(),
                habilitado = sinGuardar > 0,
                cargando = e.guardando == "despacho",
            )
            // `admiteCambios && esStarken(transportista guardado)` de la web: `editable` aquí ya es `admiteCambios`.
            if (editable && (d?.transporte ?: "").trim().equals("starken", ignoreCase = true)) CotizarStarken(q, e, vm)
            // Logística de Despachos: con la nota de pedido, también después de despachar; completada, solo se lee.
            if (aprobada && q.notas.any { !it.anulada }) {
                Divisor(Modifier.padding(vertical = 4.dp))
                CamposLogistica(d, q.estadoOperativo != EstadoOperativo.COMPLETADA, e.ocupado) { l ->
                    vm.flujo({ Acciones.logisticaDespacho(it.id, it.actualizada, it.despacho ?: Despacho(), l) }, "Logística guardada.")
                }
            }
        }
    }
}

// --- Observaciones y ganancia ---------------------------------------------------------------------------------

@Composable
private fun SeccionObservaciones(q: Cotizacion, editable: Boolean, e: EstadoCotizador, vm: CotizadorViewModel) {
    var texto by remember(q.id, q.actualizada) { mutableStateOf(q.observaciones ?: "") }
    SinGuardar("observaciones", if (editable && texto.trim() != (q.observaciones ?: "")) 1 else 0)
    SeccionPlegable("Observaciones", q.observaciones?.takeIf { it.isNotBlank() } ?: "Agregar indicaciones para el documento", Iconos.Notas) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Campo(texto, { texto = it }, "Observaciones", lineas = 3, habilitado = editable && !e.ocupado, largoMaximo = 2000)
            if (editable) BotonPrincipal(
                "Guardar observaciones",
                { vm.editar("observaciones", { observaciones(texto) }) },
                Modifier.fillMaxWidth(),
                habilitado = texto.trim() != (q.observaciones ?: "") && !e.ocupado,
                cargando = e.guardando == "observaciones",
            )
        }
    }
}

@Composable
private fun SeccionGanancia(q: Cotizacion, editable: Boolean, e: EstadoCotizador, vm: CotizadorViewModel) {
    val guardado = q.margenCotizacion?.let { jsTexto(margenAPorcentaje(it)).replace('.', ',') } ?: ""
    var texto by remember(q.id, q.actualizada) { mutableStateOf(guardado) }
    SinGuardar("ganancia", if (editable && texto != guardado) 1 else 0)
    var error by remember { mutableStateOf<String?>(null) }
    SeccionPlegable(
        "Ganancia especial de la cotización",
        q.margenCotizacion?.let { "${pct(margenAPorcentaje(it))} en todos los productos" } ?: "La de cada categoría",
        Iconos.Porcentaje,
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(
                "Pasa por encima de la ganancia de cada categoría y por debajo de la de cada línea. No cambia la nota de pedido.",
                style = MaterialTheme.typography.bodySmall,
                color = Neltume.colores.apagado,
            )
            Campo(texto, { texto = it; error = null }, "Ganancia", error = error, teclado = KeyboardType.Decimal, sufijo = "%", habilitado = editable && !e.ocupado)
            if (editable) Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                if (q.margenCotizacion != null) BotonSecundario("Restaurar", { vm.editar("margen", { margenCotizacion(null) }) }, Modifier.weight(1f))
                BotonPrincipal("Aplicar", {
                    error = errorMargenTexto(texto)
                    if (error == null) vm.editar("margen", { margenCotizacion(porcentajeAMargen(leerPorcentajeConSigno(texto))) })
                }, Modifier.weight(1f), habilitado = texto.isNotBlank(), cargando = e.guardando == "margen")
            }
        }
    }
}
