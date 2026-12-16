package cl.puertasneltume.cotizador.nucleo.reglas

import cl.puertasneltume.cotizador.nucleo.modelo.Separador
import cl.puertasneltume.cotizador.nucleo.modelo.TipoSeparador

// Separadores del detalle: port de src/negocio/separadores.ts (las mismas entradas se verifican con
// vectores/separadores.json). Un espacio, un título o una línea entre los ítems; guardan cuántos ítems tienen encima.

const val MAX_SEPARADORES = 60
const val LARGO_TITULO_SEPARADOR = 120

/** Fila del detalle en el orden del documento: un ítem (por su índice) o un separador. */
sealed interface FilaDetalle {
    data class Item(val indice: Int) : FilaDetalle
    data class Sep(val separador: Separador) : FilaDetalle
}

/** Posiciones dentro de 0…`total`, ordenados por posición (estable); un título vacío pasa a ser un espacio. */
fun normalizarSeparadores(separadores: List<Separador>?, total: Int): List<Separador> =
    (separadores ?: emptyList()).map { s ->
        val texto = if (s.tipo == TipoSeparador.TITULO) s.texto?.trim()?.ifEmpty { null } else null
        val tipo = if (s.tipo == TipoSeparador.TITULO && texto == null) TipoSeparador.ESPACIO else s.tipo
        s.copy(tipo = tipo, posicion = s.posicion.coerceIn(0, total), texto = texto)
    }.sortedBy { it.posicion }

/** El detalle completo, ítems y separadores intercalados. */
fun filasDetalle(total: Int, separadores: List<Separador>?): List<FilaDetalle> {
    val lista = normalizarSeparadores(separadores, total)
    val filas = mutableListOf<FilaDetalle>()
    var k = 0
    for (i in 0..total) {
        while (k < lista.size && lista[k].posicion == i) filas += FilaDetalle.Sep(lista[k++])
        if (i < total) filas += FilaDetalle.Item(i)
    }
    return filas
}

/** De las filas a separadores con posición: lo inverso de `filasDetalle` (sirve tras arrastrar en la lista). */
fun separadoresDesdeFilas(filas: List<FilaDetalle>): List<Separador> {
    var items = 0
    return filas.mapNotNull { f ->
        when (f) {
            is FilaDetalle.Item -> { items++; null }
            is FilaDetalle.Sep -> f.separador.copy(posicion = items)
        }
    }
}

/** Sube o baja un separador una fila; en el borde (o si no existe) devuelve la misma lista. */
fun moverSeparador(separadores: List<Separador>, id: String, arriba: Boolean, total: Int): List<Separador> {
    val filas = filasDetalle(total, separadores).toMutableList()
    val i = filas.indexOfFirst { it is FilaDetalle.Sep && it.separador.id == id }
    val j = if (arriba) i - 1 else i + 1
    if (i < 0 || j < 0 || j >= filas.size) return separadores.toList()
    filas[i] = filas[j].also { filas[j] = filas[i] }
    return separadoresDesdeFilas(filas)
}

/** Resultado de subir o bajar un ítem: los separadores como quedan y, si corresponde, el reordenar de los ítems. */
data class MovimientoItem(val separadores: List<Separador>, val reordenar: Pair<Int, Int>?)

/**
 * Sube o baja un ítem una fila. Si la vecina es un separador, el ítem pasa al otro lado sin reordenar los ítems; si
 * es otro ítem, se reordenan.
 */
fun moverItemEnDetalle(separadores: List<Separador>, indice: Int, arriba: Boolean, total: Int): MovimientoItem {
    val filas = filasDetalle(total, separadores).toMutableList()
    val i = filas.indexOfFirst { it is FilaDetalle.Item && it.indice == indice }
    val j = if (arriba) i - 1 else i + 1
    if (i < 0 || j < 0 || j >= filas.size) return MovimientoItem(normalizarSeparadores(separadores, total), null)
    return when (val vecina = filas[j]) {
        is FilaDetalle.Sep -> {
            filas[i] = vecina.also { filas[j] = filas[i] }
            MovimientoItem(separadoresDesdeFilas(filas), null)
        }
        is FilaDetalle.Item -> MovimientoItem(normalizarSeparadores(separadores, total), indice to vecina.indice)
    }
}

/** Posiciones tras mover un ítem de `desde` a `hasta` (como hace el servidor sin separadores explícitos). */
fun separadoresTrasMover(separadores: List<Separador>, desde: Int, hasta: Int, total: Int): List<Separador> {
    val lista = normalizarSeparadores(separadores, total)
    if (desde == hasta) return lista
    return lista.map { s ->
        when {
            desde < hasta && s.posicion > desde && s.posicion <= hasta -> s.copy(posicion = s.posicion - 1)
            desde > hasta && s.posicion > hasta && s.posicion <= desde -> s.copy(posicion = s.posicion + 1)
            else -> s
        }
    }
}

/** Nombre del separador para lectura en voz y botones: «título «Baños»», «línea». */
fun nombreSeparador(s: Separador): String =
    if (s.tipo == TipoSeparador.TITULO && s.texto != null) "título «${s.texto}»" else s.tipo.nombre.lowercase()
