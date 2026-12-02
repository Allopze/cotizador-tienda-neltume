package cl.puertasneltume.cotizador.cotizar.operacion

import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import cl.puertasneltume.cotizador.comun.LocalContenedor
import cl.puertasneltume.cotizador.diseno.Campo
import cl.puertasneltume.cotizador.diseno.Dato
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.diseno.Radios
import cl.puertasneltume.cotizador.nucleo.modelo.Cliente
import cl.puertasneltume.cotizador.nucleo.modelo.ClienteDirectorio
import cl.puertasneltume.cotizador.nucleo.modelo.ClienteRegistrado
import cl.puertasneltume.cotizador.nucleo.modelo.ReceptorFacturacion
import cl.puertasneltume.cotizador.nucleo.reglas.correoValido
import cl.puertasneltume.cotizador.nucleo.reglas.normalizarRut
import cl.puertasneltume.cotizador.nucleo.reglas.receptorDesdeCliente
import cl.puertasneltume.cotizador.nucleo.reglas.receptorTieneContenido
import kotlinx.coroutines.delay

// Receptor de la factura en el seguimiento (receptor-facturacion.tsx y clientes/autocompletar-receptor.tsx).

private const val LARGO_CAMPO = 300
private const val ESPERA_SUGERENCIA_MS = 180L

private fun String?.limpio() = this?.trim()?.ifEmpty { null }

/** El borrador como se guarda (`editableAReceptor`): sin espacios sobrantes, vacío → null y el RUT con su formato. */
internal fun receptorLimpio(r: ReceptorFacturacion) = ReceptorFacturacion(
    razonSocial = r.razonSocial.limpio(),
    rut = r.rut?.let { normalizarRut(it) ?: it.limpio() },
    giro = r.giro.limpio(),
    direccion = r.direccion.limpio(),
    comuna = r.comuna.limpio(),
    correo = r.correo.limpio(),
)

/** ¿Dicen lo mismo? Dos receptores vacíos son iguales (`mismosReceptores`). */
internal fun mismosReceptores(a: ReceptorFacturacion?, b: ReceptorFacturacion?): Boolean {
    val hayA = receptorTieneContenido(a)
    val hayB = receptorTieneContenido(b)
    if (!hayA && !hayB) return true
    if (!hayA || !hayB) return false
    return a == b
}

/** Formato del RUT y del correo cuando tienen algo escrito (`validarReceptorEditable`). */
internal fun validarReceptor(r: ReceptorFacturacion): Map<String, String> = buildMap {
    val rut = r.rut?.trim().orEmpty()
    val correo = r.correo?.trim().orEmpty()
    if (rut.isNotEmpty() && normalizarRut(rut) == null) put("rut", "Revisa el RUT (ej. 76.543.210-3).")
    if (correo.isNotEmpty() && !correoValido(correo)) put("correo", "Revisa el correo (ej. facturas@empresa.cl).")
}

/**
 * Receptor precargado desde el registro del cliente (`combinarReceptorConRegistro`): el receptor guardado en la ficha
 * si tiene algo; si no, los datos de la cotización completados con los de la ficha.
 */
internal fun combinarReceptorConRegistro(cliente: Cliente?, registro: ClienteRegistrado): ReceptorFacturacion {
    val propio = registro.receptorFacturacion
    if (propio != null && receptorTieneContenido(propio)) return propio.copy(correo = propio.correo ?: registro.correo)
    return receptorDesdeCliente(
        Cliente(
            nombre = cliente?.nombre ?: registro.nombre,
            rut = cliente?.rut ?: registro.rut,
            giro = cliente?.giro ?: registro.giro,
            direccion = cliente?.direccion ?: registro.direccion,
            comuna = cliente?.comuna ?: registro.comuna,
        ),
        registro.correo,
    )
}

/** Una ficha sugerida como receptor (`receptorDesdeSugerencia`). */
internal fun receptorDesdeSugerencia(c: ClienteDirectorio): ReceptorFacturacion {
    val propio = c.receptorFacturacion
    if (propio != null && receptorTieneContenido(propio)) return propio.copy(correo = propio.correo ?: c.correo)
    return ReceptorFacturacion(c.nombre, c.rut, c.giro, c.direccion, c.comuna, c.correo)
}

/**
 * Los campos del receptor, con los rótulos de la web. La razón social y el RUT sugieren clientes frecuentes
 * registrados mientras se escribe; elegir uno llena todo el receptor. El RUT toma su formato al salir del campo.
 */
@Composable
fun CamposReceptorFacturacion(
    valor: ReceptorFacturacion,
    errores: Map<String, String>,
    habilitado: Boolean = true,
    autocompletar: Boolean = true,
    nota: String? = "Comuna y correo son opcionales. La factura se emite fuera de esta app.",
    alCambiar: (ReceptorFacturacion) -> Unit,
) {
    val c = Neltume.colores
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        CampoSugerido(
            valor.razonSocial.orEmpty(), "Razón social *", null, porRut = false, habilitado, autocompletar,
            KeyboardCapitalization.Words, { alCambiar(valor.copy(razonSocial = it)) }, {},
        ) { alCambiar(receptorDesdeSugerencia(it)) }
        CampoSugerido(
            valor.rut.orEmpty(), "RUT *", errores["rut"], porRut = true, habilitado, autocompletar,
            KeyboardCapitalization.Characters, { alCambiar(valor.copy(rut = it)) },
            { valor.rut?.let { normalizarRut(it) }?.takeIf { it != valor.rut }?.let { alCambiar(valor.copy(rut = it)) } },
        ) { alCambiar(receptorDesdeSugerencia(it)) }
        Campo(valor.giro.orEmpty(), { alCambiar(valor.copy(giro = it)) }, "Giro *", habilitado = habilitado, largoMaximo = LARGO_CAMPO)
        Campo(valor.direccion.orEmpty(), { alCambiar(valor.copy(direccion = it)) }, "Dirección *", habilitado = habilitado, largoMaximo = LARGO_CAMPO)
        Campo(
            valor.comuna.orEmpty(), { alCambiar(valor.copy(comuna = it)) }, "Comuna (opcional)",
            habilitado = habilitado, mayusculas = KeyboardCapitalization.Words, largoMaximo = LARGO_CAMPO,
        )
        Campo(
            valor.correo.orEmpty(), { alCambiar(valor.copy(correo = it)) }, "Correo para factura (opcional)",
            error = errores["correo"], teclado = KeyboardType.Email, habilitado = habilitado, largoMaximo = LARGO_CAMPO,
        )
        if (nota != null) Text(nota, style = MaterialTheme.typography.bodySmall, color = c.apagado)
    }
}

/** Razón social o RUT con la lista de clientes frecuentes debajo (`CampoReceptorSugerido`). */
@Composable
private fun CampoSugerido(
    valor: String,
    etiqueta: String,
    error: String?,
    porRut: Boolean,
    habilitado: Boolean,
    autocompletar: Boolean,
    mayusculas: KeyboardCapitalization,
    alEscribir: (String) -> Unit,
    alSalir: () -> Unit,
    alElegir: (ClienteDirectorio) -> Unit,
) {
    val c = Neltume.colores
    val api = LocalContenedor.current.api
    var enfocado by remember { mutableStateOf(false) }
    var omitir by remember { mutableStateOf(false) }
    var sugerencias by remember { mutableStateOf<List<ClienteDirectorio>>(emptyList()) }
    LaunchedEffect(valor, enfocado, habilitado, autocompletar) {
        val consulta = valor.trim()
        if (!autocompletar || !habilitado || !enfocado || omitir || consulta.length < 2) {
            omitir = false
            if (!enfocado || consulta.length < 2) sugerencias = emptyList()
            return@LaunchedEffect
        }
        delay(ESPERA_SUGERENCIA_MS)
        sugerencias = runCatching { api.sugerirClientes(consulta) }.getOrNull().orEmpty().filter { it.registrado }
    }
    Column(
        Modifier.onFocusChanged {
            if (enfocado && !it.hasFocus) {
                sugerencias = emptyList()
                alSalir()
            }
            enfocado = it.hasFocus
        },
    ) {
        Campo(
            valor, alEscribir, etiqueta, error = error, habilitado = habilitado, mayusculas = mayusculas, largoMaximo = LARGO_CAMPO,
        )
        if (autocompletar && sugerencias.isNotEmpty()) Column(
            Modifier.fillMaxWidth().padding(top = 4.dp).clip(Radios.md).border(1.dp, c.lineaMedia, Radios.md),
        ) {
            sugerencias.forEach { s ->
                val r = receptorDesdeSugerencia(s)
                val titulo = (if (porRut) r.rut ?: s.rut else r.razonSocial ?: s.nombre) ?: s.nombre ?: s.rut ?: "Cliente"
                val secundario = if (porRut) r.razonSocial ?: s.nombre else r.rut?.let { normalizarRut(it) ?: it } ?: s.rut
                val detalle = listOfNotNull(secundario, r.giro, r.comuna).filter { it.isNotBlank() }.joinToString(" · ")
                Column(
                    Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp)
                        .clickable {
                            omitir = true
                            sugerencias = emptyList()
                            alElegir(s)
                        }
                        .padding(horizontal = 12.dp, vertical = 8.dp),
                ) {
                    Text(titulo, style = MaterialTheme.typography.bodyMedium, color = c.tinta)
                    if (detalle.isNotEmpty()) Text(detalle, style = MaterialTheme.typography.bodySmall, color = c.apagado)
                }
            }
        }
    }
}

/** Resumen de solo lectura del receptor guardado cuando la venta ya figura facturada (`ResumenReceptor`). */
@Composable
internal fun ResumenReceptor(r: ReceptorFacturacion) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        listOf(
            "Razón social" to r.razonSocial,
            "RUT" to r.rut,
            "Giro" to r.giro,
            "Dirección" to r.direccion,
            "Comuna" to r.comuna,
            "Correo" to r.correo,
        ).forEach { (rotulo, valor) -> if (!valor.isNullOrEmpty()) Dato(rotulo, valor) }
    }
}
