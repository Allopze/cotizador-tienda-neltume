package cl.puertasneltume.cotizador.nucleo

import cl.puertasneltume.cotizador.nucleo.api.JsonNeltume
import cl.puertasneltume.cotizador.nucleo.modelo.Separador
import cl.puertasneltume.cotizador.nucleo.reglas.FilaDetalle
import cl.puertasneltume.cotizador.nucleo.reglas.filasDetalle
import cl.puertasneltume.cotizador.nucleo.reglas.moverItemEnDetalle
import cl.puertasneltume.cotizador.nucleo.reglas.moverSeparador
import cl.puertasneltume.cotizador.nucleo.reglas.normalizarSeparadores
import cl.puertasneltume.cotizador.nucleo.reglas.separadoresDesdeFilas
import cl.puertasneltume.cotizador.nucleo.reglas.separadoresTrasMover
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * Paridad con la web: cada caso de vectores/separadores.json (generado por tests/vectores-separadores-movil.test.ts con
 * src/negocio/separadores.ts) debe dar lo mismo con el port de nucleo/reglas/Separadores.kt.
 */
class SeparadoresTest {
    private val vectores: JsonObject =
        JsonNeltume.parseToJsonElement(javaClass.getResource("/vectores/separadores.json")!!.readText()).jsonObject

    private fun casos(nombre: String) = vectores[nombre]!!.jsonArray.map { it.jsonObject }
    private fun JsonObject.entrada() = this["entrada"]!!.jsonObject
    private fun JsonObject.total() = this["total"]!!.jsonPrimitive.int
    private fun JsonObject.lista(): List<Separador> = JsonNeltume.decodeFromJsonElement(this["separadores"]!!)
    private fun lista(e: JsonElement): List<Separador> = JsonNeltume.decodeFromJsonElement(e)

    @Test
    fun normalizar() = casos("normalizar").forEach { c ->
        val e = c.entrada()
        assertEquals(lista(c["salida"]!!), normalizarSeparadores(e.lista(), e.total()), "$e")
    }

    @Test
    fun filas() = casos("filasDetalle").forEach { c ->
        val e = c.entrada()
        val esperado = c["salida"]!!.jsonArray.map { f ->
            val o = f.jsonObject
            o["item"]?.jsonPrimitive?.int?.let { "item $it" } ?: "sep ${o["separador"]!!.jsonPrimitive.content}"
        }
        val obtenido = filasDetalle(e.total(), e.lista()).map {
            when (it) {
                is FilaDetalle.Item -> "item ${it.indice}"
                is FilaDetalle.Sep -> "sep ${it.separador.id}"
            }
        }
        assertEquals(esperado, obtenido, "$e")
        // Volver de las filas a los separadores da la lista normalizada.
        assertEquals(normalizarSeparadores(e.lista(), e.total()), separadoresDesdeFilas(filasDetalle(e.total(), e.lista())))
    }

    @Test
    fun moverUnSeparador() {
        val todos = casos("moverSeparador")
        assertTrue(todos.isNotEmpty())
        todos.forEach { c ->
            val e = c.entrada()
            val arriba = e["hacia"]!!.jsonPrimitive.content == "arriba"
            assertEquals(lista(c["salida"]!!), moverSeparador(e.lista(), e["id"]!!.jsonPrimitive.content, arriba, e.total()), "$e")
        }
    }

    @Test
    fun moverUnItem() = casos("moverItemEnDetalle").forEach { c ->
        val e = c.entrada()
        val arriba = e["hacia"]!!.jsonPrimitive.content == "arriba"
        val r = moverItemEnDetalle(e.lista(), e["indice"]!!.jsonPrimitive.int, arriba, e.total())
        val salida = c["salida"]!!.jsonObject
        assertEquals(lista(salida["separadores"]!!), r.separadores, "$e")
        val reordenar = salida["reordenar"]!!.takeIf { it !is JsonNull }?.jsonObject
        assertEquals(reordenar?.let { it["desde"]!!.jsonPrimitive.int to it["hasta"]!!.jsonPrimitive.int }, r.reordenar, "$e")
    }

    @Test
    fun trasMoverItems() = casos("separadoresTrasMover").forEach { c ->
        val e = c.entrada()
        val obtenido = separadoresTrasMover(e.lista(), e["desde"]!!.jsonPrimitive.int, e["hasta"]!!.jsonPrimitive.int, e.total())
        assertEquals(lista(c["salida"]!! as JsonArray), obtenido, "$e")
    }
}
