package cl.puertasneltume.cotizador.clientes

import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import cl.puertasneltume.cotizador.comun.LocalContenedor
import cl.puertasneltume.cotizador.cotizar.CamposReceptor
import cl.puertasneltume.cotizador.diseno.Aviso
import cl.puertasneltume.cotizador.diseno.BotonPrincipal
import cl.puertasneltume.cotizador.diseno.BotonSecundario
import cl.puertasneltume.cotizador.diseno.Campo
import cl.puertasneltume.cotizador.diseno.ChipFiltro
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.diseno.Rotulo
import cl.puertasneltume.cotizador.diseno.TituloSeccion
import cl.puertasneltume.cotizador.diseno.TonoAviso
import cl.puertasneltume.cotizador.nucleo.api.Acciones
import cl.puertasneltume.cotizador.nucleo.api.FalloApi
import cl.puertasneltume.cotizador.nucleo.api.JsonNeltume
import cl.puertasneltume.cotizador.nucleo.modelo.ClienteDirectorio
import cl.puertasneltume.cotizador.nucleo.modelo.ClienteRegistrado
import cl.puertasneltume.cotizador.nucleo.modelo.ReceptorFacturacion
import cl.puertasneltume.cotizador.nucleo.modelo.TipoDocumento
import cl.puertasneltume.cotizador.nucleo.reglas.correoValido
import cl.puertasneltume.cotizador.nucleo.reglas.normalizarRut
import cl.puertasneltume.cotizador.nucleo.reglas.receptorTieneContenido
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** Alta o edición de un cliente (`ModoClienteDialogo` de dialogo-cliente.tsx). */
sealed interface ModoCliente {
    /** Nuevo; `inicial` trae los datos de un cliente que solo aparece en cotizaciones. */
    data class Nuevo(val inicial: ClienteDirectorio? = null) : ModoCliente
    data class Editar(val cliente: ClienteRegistrado) : ModoCliente
}

/** Ficha registrada desde una fila del directorio (`directorARegistrado`). */
internal fun ClienteDirectorio.comoRegistrado() = ClienteRegistrado(
    id = id ?: "", nombre = nombre ?: "", rut = rut, giro = giro, telefono = telefono, direccion = direccion, comuna = comuna,
    correo = correo, notas = notas, documentoHabitual = documentoHabitual, receptorFacturacion = receptorFacturacion,
    creado = actualizado ?: "", actualizado = actualizado ?: "",
)

internal fun tituloHoja(modo: ModoCliente) = when {
    modo is ModoCliente.Editar -> "Editar cliente: ${modo.cliente.nombre}"
    (modo as ModoCliente.Nuevo).inicial?.nombre?.isNotEmpty() == true -> "Guardar como cliente frecuente"
    else -> "Nuevo cliente frecuente"
}

/** RUT y correo del receptor, con los textos de `validarReceptorEditable`. */
internal fun erroresReceptor(r: ReceptorFacturacion): Map<String, String> = buildMap {
    r.rut?.trim()?.takeIf { it.isNotEmpty() && normalizarRut(it) == null }?.let { put("rut", "Revisa el RUT (ej. 76.543.210-3).") }
    r.correo?.trim()?.takeIf { it.isNotEmpty() && !correoValido(it) }?.let { put("correo", "Revisa el correo (ej. facturas@empresa.cl).") }
}

/** El receptor como lo envía la web (`editableAReceptor`): recortado y con el RUT normalizado si es válido. */
internal fun receptorLimpio(r: ReceptorFacturacion) = ReceptorFacturacion(
    razonSocial = r.razonSocial?.trim()?.ifEmpty { null },
    rut = r.rut?.let { normalizarRut(it) ?: it.trim().ifEmpty { null } },
    giro = r.giro?.trim()?.ifEmpty { null },
    direccion = r.direccion?.trim()?.ifEmpty { null },
    comuna = r.comuna?.trim()?.ifEmpty { null },
    correo = r.correo?.trim()?.ifEmpty { null },
)

/** La hoja se rehace al cambiar de ficha (p. ej. con «Abrir ficha existente»), como la `key` del formulario web. */
@Composable
fun HojaCliente(modo: ModoCliente, alCerrar: () -> Unit, alAbrirExistente: (ClienteRegistrado) -> Unit, alGuardado: (ClienteRegistrado?, editado: Boolean) -> Unit) {
    key(modo) { FormularioCliente(modo, alCerrar, alAbrirExistente, alGuardado) }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
private fun FormularioCliente(modo: ModoCliente, alCerrar: () -> Unit, alAbrirExistente: (ClienteRegistrado) -> Unit, alGuardado: (ClienteRegistrado?, Boolean) -> Unit) {
    val c = Neltume.colores
    val api = LocalContenedor.current.api
    val alcance = rememberCoroutineScope()
    val editar = modo as? ModoCliente.Editar
    val base = editar?.cliente?.let { ClienteDirectorio(nombre = it.nombre, rut = it.rut, giro = it.giro, telefono = it.telefono, direccion = it.direccion, comuna = it.comuna, correo = it.correo, notas = it.notas, documentoHabitual = it.documentoHabitual, receptorFacturacion = it.receptorFacturacion) }
        ?: (modo as ModoCliente.Nuevo).inicial?.let { ClienteDirectorio(nombre = it.nombre, rut = it.rut, giro = it.giro, telefono = it.telefono, direccion = it.direccion, comuna = it.comuna) }
    var nombre by remember { mutableStateOf(base?.nombre ?: "") }
    var rut by remember { mutableStateOf(base?.rut ?: "") }
    var giro by remember { mutableStateOf(base?.giro ?: "") }
    var telefono by remember { mutableStateOf(base?.telefono ?: "") }
    var comuna by remember { mutableStateOf(base?.comuna ?: "") }
    var direccion by remember { mutableStateOf(base?.direccion ?: "") }
    var correo by remember { mutableStateOf(base?.correo ?: "") }
    var notas by remember { mutableStateOf(base?.notas ?: "") }
    var documento by remember { mutableStateOf(base?.documentoHabitual) }
    var receptor by remember { mutableStateOf(base?.receptorFacturacion ?: ReceptorFacturacion()) }
    var errorCampo by remember { mutableStateOf<Pair<String, String>?>(null) }
    var errorReceptor by remember { mutableStateOf(mapOf<String, String>()) }
    var error by remember { mutableStateOf<String?>(null) }
    var duplicado by remember { mutableStateOf<ClienteRegistrado?>(null) }
    var guardando by remember { mutableStateOf(false) }
    fun guardar() {
        if (guardando) return
        error = null
        errorCampo = null
        duplicado = null
        val rutNorm = rut.trim().takeIf { it.isNotEmpty() }?.let { normalizarRut(it) }
        errorCampo = when {
            nombre.isBlank() -> "nombre" to "El nombre del cliente es obligatorio."
            rut.isNotBlank() && rutNorm == null -> "rut" to "Revisa el RUT (ej. 76.543.210-3) o déjalo vacío."
            correo.isNotBlank() && !correoValido(correo) -> "correo" to "Revisa el correo electrónico (ej. facturas@empresa.cl)."
            else -> null
        }
        if (errorCampo != null) return
        var receptorFinal: ReceptorFacturacion? = null
        if (documento == TipoDocumento.FACTURA) {
            errorReceptor = erroresReceptor(receptor)
            if (errorReceptor.isNotEmpty()) {
                error = "Revisa el RUT o correo de facturación antes de guardar."
                return
            }
            receptorFinal = receptorLimpio(receptor).takeIf { receptorTieneContenido(it) }
        }
        val cuerpo = buildJsonObject {
            if (editar != null) {
                put("id", editar.cliente.id)
                put("actualizado", editar.cliente.actualizado)
            }
            put("nombre", nombre.trim())
            put("rut", rutNorm)
            put("giro", giro.trim().ifEmpty { null })
            put("telefono", telefono.trim().ifEmpty { null })
            put("direccion", direccion.trim().ifEmpty { null })
            put("comuna", comuna.trim().ifEmpty { null })
            put("correo", correo.trim().ifEmpty { null })
            put("notas", notas.trim().ifEmpty { null })
            put("documentoHabitual", documento?.clave)
            put("receptorFacturacion", receptorFinal?.let { Acciones.receptorJson(it) } ?: JsonNull)
        }
        alcance.launch {
            guardando = true
            try {
                alGuardado(if (editar != null) api.editarCliente(cuerpo) else api.crearCliente(cuerpo), editar != null)
            } catch (x: FalloApi) {
                if (x.codigo == "rut_duplicado") duplicado = x.detalle?.get("clienteExistente")?.let {
                    runCatching { JsonNeltume.decodeFromJsonElement(ClienteRegistrado.serializer(), it) }.getOrNull()
                }
                error = x.message
            } finally {
                guardando = false
            }
        }
    }
    val errorDe = { campo: String -> errorCampo?.takeIf { it.first == campo }?.second }
    ModalBottomSheet({ if (!guardando) alCerrar() }, sheetState = rememberModalBottomSheetState(true), containerColor = c.superficie) {
        Column(
            Modifier.fillMaxWidth().imePadding().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).navigationBarsPadding().padding(bottom = 16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            TituloSeccion(tituloHoja(modo))
            Campo(nombre, { nombre = it }, "Nombre *", error = errorDe("nombre"), mayusculas = KeyboardCapitalization.Words, largoMaximo = 300, habilitado = !guardando)
            Campo(rut, { rut = it }, "RUT", error = errorDe("rut"), mayusculas = KeyboardCapitalization.Characters, largoMaximo = 300, habilitado = !guardando)
            Campo(giro, { giro = it }, "Giro", largoMaximo = 300, habilitado = !guardando)
            Campo(telefono, { telefono = it }, "Teléfono", teclado = KeyboardType.Phone, largoMaximo = 300, habilitado = !guardando)
            Campo(comuna, { comuna = it }, "Comuna", mayusculas = KeyboardCapitalization.Words, largoMaximo = 300, habilitado = !guardando)
            Campo(direccion, { direccion = it }, "Dirección", largoMaximo = 300, habilitado = !guardando)
            Campo(correo, { correo = it }, "Correo", error = errorDe("correo"), teclado = KeyboardType.Email, largoMaximo = 300, habilitado = !guardando)
            Campo(notas, { notas = it }, "Notas (opcional)", lineas = 2, largoMaximo = 1000, habilitado = !guardando)
            Rotulo("Documento habitual al aprobar (opcional)")
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                ChipFiltro("Sin definir", documento == null, { documento = null; errorReceptor = emptyMap() })
                ChipFiltro("Boleta", documento == TipoDocumento.BOLETA, { documento = TipoDocumento.BOLETA; errorReceptor = emptyMap() })
                ChipFiltro("Factura", documento == TipoDocumento.FACTURA, { documento = TipoDocumento.FACTURA })
            }
            if (documento == TipoDocumento.FACTURA) {
                BotonSecundario("Copiar datos de la ficha", {
                    receptor = ReceptorFacturacion(nombre.trim(), (normalizarRut(rut) ?: rut).trim(), giro.trim(), direccion.trim(), comuna.trim(), correo.trim())
                    errorReceptor = emptyMap()
                }, habilitado = !guardando)
                Text(
                    "Opcional. Útil si este cliente factura con otra razón social o correo. Solo precarga nuevas cotizaciones con su RUT.",
                    style = MaterialTheme.typography.bodySmall,
                    color = c.apagado,
                )
                CamposReceptor(receptor, errorReceptor) {
                    receptor = it
                    if (errorReceptor.isNotEmpty()) errorReceptor = erroresReceptor(it)
                }
            }
            Text(
                "Esta ficha sirve para autocompletar nuevas cotizaciones. Nunca cambia cotizaciones ya emitidas ni sus PDF.",
                style = MaterialTheme.typography.bodySmall,
                color = c.apagado,
            )
            error?.let { texto ->
                Aviso(texto, tono = TonoAviso.PELIGRO) {
                    duplicado?.let { d -> BotonSecundario("Abrir ficha existente", { alAbrirExistente(d) }, Modifier.padding(top = 8.dp), habilitado = !guardando) }
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                BotonSecundario("Cancelar", alCerrar, Modifier.weight(1f), habilitado = !guardando)
                BotonPrincipal(if (guardando) "Guardando…" else "Guardar cliente", ::guardar, Modifier.weight(1f), habilitado = !guardando)
            }
        }
    }
}
