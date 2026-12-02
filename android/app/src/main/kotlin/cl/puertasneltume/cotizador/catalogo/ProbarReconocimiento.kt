package cl.puertasneltume.cotizador.catalogo

import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import cl.puertasneltume.cotizador.diseno.Campo
import cl.puertasneltume.cotizador.diseno.Hoja
import cl.puertasneltume.cotizador.diseno.Iconos
import cl.puertasneltume.cotizador.diseno.Neltume

// «Probar» de Nombres y alias (`ProbarConfiguracion` de configuracion-catalogo.tsx), aparte de ConfiguracionCatalogo.kt.

/** Prueba lo que el asistente reconocería con el borrador actual, antes de guardar. */
@Composable
internal fun ProbarReconocimiento(config: ConfiguracionCatalogo, modelos: List<String>) {
    val c = Neltume.colores
    var texto by rememberSaveable { mutableStateOf("") }
    val resultado = remember(texto, config, modelos) { probarReconocimiento(texto, config, modelos) }
    Hoja(Modifier.fillMaxWidth(), color = c.panel) {
        Campo(
            texto,
            { texto = it },
            "Probar: escribe una madera o modelo como lo diría un cliente",
            placeholder = "Ej.: raulí, willow",
            icono = Iconos.Buscar,
            accionIme = ImeAction.Done,
            mayusculas = KeyboardCapitalization.None,
            largoMaximo = 80,
        )
        Spacer(Modifier.height(4.dp))
        Text(
            resultado,
            Modifier.semantics { liveRegion = LiveRegionMode.Polite },
            style = MaterialTheme.typography.bodyMedium,
            color = if (normalizarCatalogo(texto).isEmpty()) c.apagado else c.tinta,
        )
    }
}
