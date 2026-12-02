package cl.puertasneltume.cotizador.catalogo

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withLink
import androidx.compose.ui.unit.dp
import cl.puertasneltume.cotizador.diseno.Neltume

// Vacíos del catálogo con el texto solo de la web (un párrafo, sin título): gestion-manuales.tsx y modelos-catalogo.tsx.

@Composable
private fun TextoVacio(texto: AnnotatedString) {
    Text(
        texto,
        Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 24.dp),
        style = MaterialTheme.typography.bodyMedium,
        color = Neltume.colores.apagado,
        textAlign = TextAlign.Center,
    )
}

/** Gestionar sin productos: «No se encontraron productos.» con búsqueda; si no, el párrafo con el enlace a Agregar. */
@Composable
internal fun VacioGestion(buscando: Boolean, agregar: () -> Unit) {
    val c = Neltume.colores
    TextoVacio(
        if (buscando) AnnotatedString("No se encontraron productos.")
        else buildAnnotatedString {
            append("Aún no hay productos agregados a mano. Busca un código, modelo, madera o medida para corregir uno de la planilla, o ")
            val estilo = TextLinkStyles(SpanStyle(color = c.verde, textDecoration = TextDecoration.Underline))
            withLink(LinkAnnotation.Clickable("agregar", estilo) { agregar() }) { append("agrega un producto") }
            append(".")
        },
    )
}

/** Modelos sin coincidencias. */
@Composable
internal fun VacioModelos(filtro: String) = TextoVacio(AnnotatedString("Ningún modelo coincide con «$filtro»."))
