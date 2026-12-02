package cl.puertasneltume.cotizador.catalogo

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import cl.puertasneltume.cotizador.comun.vm
import cl.puertasneltume.cotizador.diseno.Aviso
import cl.puertasneltume.cotizador.diseno.Neltume
import cl.puertasneltume.cotizador.diseno.TituloSeccion
import cl.puertasneltume.cotizador.diseno.TonoAviso
import cl.puertasneltume.cotizador.nucleo.reglas.PrefillAlta
import cl.puertasneltume.cotizador.nucleo.reglas.PreguntaPendiente

/** Rótulo del botón que abre el alta desde una pregunta pendiente (`botonAlta` de preguntas-pendientes.tsx). */
fun textoBotonAlta(p: PreguntaPendiente): String? =
    if (p.alta == null) null else if (p.modeloNuevo) "Es otro modelo: crearlo en el catálogo" else "Crear en el catálogo"

/**
 * «Crear en el catálogo» desde un ítem pendiente (el `Dialogo` de preguntas-pendientes.tsx): el alta de catálogo con
 * los datos del ítem ya escritos. Al guardar, `alGuardado` (la web vuelve a pedir la cotización para que el ítem se
 * resuelva); al cerrar sin guardar, se descarta el borrador del servidor.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HojaAltaCatalogo(inicial: PrefillAlta, alCerrar: () -> Unit, alGuardado: () -> Unit) {
    val alta = vm(key = "alta-pendiente-${inicial.hashCode()}") { AltaViewModel(it, inicial) }
    LaunchedEffect(alta.guardado) {
        if (alta.guardado != null) {
            alta.descartar()
            alGuardado()
        }
    }
    val cerrar = {
        if (alta.ocupado == null) {
            alta.descartar()
            alCerrar()
        }
    }
    ModalBottomSheet(cerrar, sheetState = rememberModalBottomSheetState(true), containerColor = Neltume.colores.superficie) {
        Column(Modifier.fillMaxWidth()) {
            TituloSeccion("Crear en el catálogo", Modifier.padding(horizontal = 20.dp))
            Aviso(
                "Lo que crees aquí queda en el catálogo para todas las cotizaciones. Si es algo solo para este cliente " +
                    "(otro espesor, una medida especial), cierra esta hoja y usa «Cotizar como especial».",
                Modifier.padding(horizontal = 20.dp, vertical = 10.dp),
                TonoAviso.ATENCION,
            )
            Box { FormularioAlta(alta, 20.dp) }
        }
    }
}
