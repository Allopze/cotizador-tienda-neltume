package cl.puertasneltume.cotizador.comun

import android.content.Context
import android.content.Intent
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import cl.puertasneltume.cotizador.diseno.Aviso
import cl.puertasneltume.cotizador.diseno.BotonSecundario
import cl.puertasneltume.cotizador.diseno.BotonTexto
import cl.puertasneltume.cotizador.diseno.TonoAviso
import cl.puertasneltume.cotizador.nucleo.api.Descarga
import cl.puertasneltume.cotizador.nucleo.reglas.MAX_EXPORTACION
import cl.puertasneltume.cotizador.nucleo.reglas.NumerosCL
import cl.puertasneltume.cotizador.nucleo.reglas.ParteArchivo
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File

// Descargar un listado en Excel (Historial y Despachos, como exportacion-excel.tsx de la web): el archivo se entrega con el
// menú de compartir de Android y, si el listado no cabe en un archivo, se ofrece un botón por parte.

private const val TIPO_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

/** «7.300»: los totales del aviso de partes, con punto de miles. */
fun enMiles(n: Int) = NumerosCL.agruparMiles(n.toString())

/** «Parte 1: 1 a 5.000». */
fun textoBotonParte(p: ParteArchivo) = "Parte ${p.parte}: ${enMiles(p.desde)} a ${enMiles(p.hasta)}"

/** El tope de filas de un archivo, con punto de miles («5.000»). */
val maximoExportacion: String get() = enMiles(MAX_EXPORTACION)

/** Guarda el archivo (Excel) en la caché de la app y abre el menú de compartir («Guardar o enviar el Excel»). */
suspend fun compartirArchivo(contexto: Context, d: Descarga, nombre: String) {
    val archivo = withContext(Dispatchers.IO) {
        File(File(contexto.cacheDir, "exportaciones").apply { mkdirs() }, d.nombre ?: nombre).apply { writeBytes(d.bytes) }
    }
    val uri = FileProvider.getUriForFile(contexto, "${contexto.packageName}.archivos", archivo)
    contexto.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).apply {
        // El tipo que dijo el servidor: así Android ofrece Excel, Drive o WhatsApp para un .xlsx.
        type = d.tipo?.substringBefore(";")?.trim()?.ifEmpty { null } ?: TIPO_XLSX
        putExtra(Intent.EXTRA_STREAM, uri)
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }, "Guardar o enviar el Excel"))
}

/** El aviso de las partes: `texto` explica por qué, un botón por parte y «Cerrar». */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AvisoPartes(
    texto: String,
    partes: List<ParteArchivo>,
    exportandoParte: Int?,
    exportar: (Int) -> Unit,
    cerrar: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Aviso(texto, modifier, TonoAviso.ATENCION) {
        FlowRow(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            partes.forEach { p ->
                BotonSecundario(if (exportandoParte == p.parte) "Exportando…" else textoBotonParte(p), { exportar(p.parte) }, habilitado = exportandoParte == null)
            }
            BotonTexto("Cerrar", cerrar)
        }
    }
}
