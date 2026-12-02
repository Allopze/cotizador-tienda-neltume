package cl.puertasneltume.cotizador.cotizar.item

import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import cl.puertasneltume.cotizador.cotizar.CotizadorViewModel
import cl.puertasneltume.cotizador.cotizar.panel.PreguntasChat
import cl.puertasneltume.cotizador.nucleo.modelo.Cotizacion
import cl.puertasneltume.cotizador.nucleo.reglas.PreguntaPendiente
import cl.puertasneltume.cotizador.nucleo.reglas.preguntasPendientes

/**
 * Preguntas pendientes de un solo ítem (`preguntasItem` de cotizacion-panel.tsx): las del chat, armadas solo con su
 * pendiente. Vacía si el ítem no está pendiente.
 */
fun preguntasDelItem(q: Cotizacion, i: Int): List<PreguntaPendiente> {
    val pendiente = q.incompletos.filter { it.indice == i }
    return if (pendiente.isEmpty()) emptyList() else preguntasPendientes(q.copy(incompletos = pendiente))
}

/**
 * El detalle de un ítem pendiente muestra sus preguntas, con «Crear en el catálogo», como `PreguntasPendientes` en el
 * detalle de la web. Cada respuesta se guarda al instante.
 */
@Composable
fun PreguntasDelItem(q: Cotizacion, i: Int, editable: Boolean, vm: CotizadorViewModel) {
    val preguntas = preguntasDelItem(q, i)
    if (preguntas.isEmpty()) return
    val e by vm.estado.collectAsState()
    PreguntasChat(
        q.copy(incompletos = q.incompletos.filter { it.indice == i }),
        preguntas,
        editable = editable && !e.ocupado,
        guardando = e.guardando,
        // Tras crear el producto en el catálogo se vuelve a pedir la cotización (`alGuardar` de la web).
        altaGuardada = { p -> vm.editar("pendiente.${p.clave}", {}) },
        responder = { p, v -> vm.responderPregunta(p, v) },
        encabezado = false,
    )
}
