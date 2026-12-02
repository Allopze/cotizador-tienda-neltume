package cl.puertasneltume.cotizador.cotizar.panel

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import cl.puertasneltume.cotizador.cotizar.AccionesCotizar
import cl.puertasneltume.cotizador.cotizar.CotizadorViewModel
import cl.puertasneltume.cotizador.cotizar.ItemMenu
import cl.puertasneltume.cotizador.diseno.BotonIcono
import cl.puertasneltume.cotizador.diseno.Hoja
import cl.puertasneltume.cotizador.diseno.Iconos
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.diseno.Radios
import cl.puertasneltume.cotizador.nucleo.api.Acciones
import cl.puertasneltume.cotizador.nucleo.modelo.Cotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.EstadoCotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.Fabrica
import cl.puertasneltume.cotizador.nucleo.modelo.NotaPedido
import cl.puertasneltume.cotizador.nucleo.reglas.numeroCotizacion
import cl.puertasneltume.cotizador.nucleo.reglas.numeroNota
import cl.puertasneltume.cotizador.nucleo.reglas.ordenarNotas

/** «Cambiar N°» de la cotización: administración, con número, mientras está vigente (emitida o aprobada). */
fun cambiaNumeroCotizacion(q: Cotizacion, admin: Boolean) =
    admin && q.numero != null && (q.estado == EstadoCotizacion.EMITIDA || q.estado == EstadoCotizacion.APROBADA)

/** «Cambiar N°» de una nota: administración, aprobada, nota vigente y con su fábrica (la serie es por fábrica). */
fun cambiaNumeroNota(q: Cotizacion, n: NotaPedido, admin: Boolean) =
    admin && q.estado == EstadoCotizacion.APROBADA && !n.anulada && n.fabrica != null

/** Lo que se va a renumerar: cotización o nota (con su fábrica) y el número que tiene hoy. */
data class CambioNumero(val documento: String, val fabrica: Fabrica?, val actual: Int, val conNotas: Boolean = false)

/**
 * PDF de la cotización y de cada nota de pedido: ver (con compartir y descargar en el visor) y, en administración,
 * cambiar el número. «Regenerar PDF» no va aquí: como en la web, se ofrece solo cuando el PDF no se encuentra.
 */
@Composable
fun Documentos(q: Cotizacion, admin: Boolean, ocupado: Boolean, vm: CotizadorViewModel, acciones: AccionesCotizar) {
    val c = Neltume.colores
    var cambiar by remember { mutableStateOf<CambioNumero?>(null) }
    Hoja {
        Text("Documentos", style = MaterialTheme.typography.headlineSmall, color = c.tinta)
        Spacer(Modifier.height(8.dp))
        q.pdf?.let { pdf ->
            FilaDocumento(
                "Cotización ${q.numero?.let { "N° $it" } ?: ""}", "Para el cliente", { acciones.verDocumento(pdf) },
                cambiarNumero = if (cambiaNumeroCotizacion(q, admin)) ({ cambiar = CambioNumero("cotizacion", null, q.numero!!, q.notas.isNotEmpty()) }) else null,
                ocupado = ocupado,
            )
        }
        ordenarNotas(q.notas).forEach { n ->
            FilaDocumento(
                "Nota de pedido ${numeroNota(n.numero, n.fabrica)}",
                if (n.anulada) "Anulada" else "Para la fábrica · precios de fábrica",
                { acciones.verDocumento(n.pdf) },
                cambiarNumero = if (cambiaNumeroNota(q, n, admin)) ({ cambiar = CambioNumero("nota", n.fabrica, n.numero) }) else null,
                ocupado = ocupado,
            )
        }
    }
    cambiar?.let { d ->
        DialogoCambiarNumero(d, alCerrar = { cambiar = null }) { numero ->
            cambiar = null
            vm.flujo({ Acciones.cambiarNumero(it.id, it.actualizada, d.documento, numero, d.fabrica) })
        }
    }
}

@Composable
private fun FilaDocumento(titulo: String, detalle: String, ver: () -> Unit, cambiarNumero: (() -> Unit)?, ocupado: Boolean) {
    val c = Neltume.colores
    var menu by remember { mutableStateOf(false) }
    Row(
        Modifier.fillMaxWidth().clip(Radios.lg).clickable(onClick = ver).padding(vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.width(40.dp).height(48.dp).clip(Radios.sm).background(c.peligroVelo), contentAlignment = Alignment.Center) {
            Text("PDF", style = MaterialTheme.typography.labelSmall, color = c.peligro)
        }
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(titulo, style = MaterialTheme.typography.titleSmall, color = c.tinta)
            Text(detalle, style = MaterialTheme.typography.bodySmall, color = c.apagado)
        }
        if (cambiarNumero != null) Box {
            BotonIcono(Iconos.MasOpciones, "Más acciones de $titulo", { menu = true }, habilitado = !ocupado)
            DropdownMenu(menu, { menu = false }) {
                ItemMenu("Ver", Iconos.Ojo) { menu = false; ver() }
                ItemMenu("Cambiar N°", Iconos.Numero) { menu = false; cambiarNumero() }
            }
        } else BotonIcono(Iconos.Derecha, "Ver $titulo", ver)
    }
}

/** Mensaje de «No se encontró el PDF», el de `recuperarPdf` en src/app/cotizador.tsx. */
fun textoPdfPerdido(q: Cotizacion, documento: String, fabrica: Fabrica?): String {
    val nota = if (documento == "nota") q.notas.filter { it.fabrica == fabrica }.let { n -> n.firstOrNull { !it.anulada } ?: n.firstOrNull() } else null
    val cual = if (nota != null) "la nota de pedido ${numeroNota(nota.numero, nota.fabrica)}" else "la cotización ${numeroCotizacion(q.numero)}"
    return "El archivo de $cual ya no está en el servidor. Se puede regenerar con los mismos datos con que se emitió."
}
