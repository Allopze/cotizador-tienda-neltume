package cl.puertasneltume.cotizador.cotizar.item

import cl.puertasneltume.cotizador.nucleo.reglas.errorDescuentoItem
import cl.puertasneltume.cotizador.cotizar.nombreItem
import cl.puertasneltume.cotizador.cotizar.vistaItems
import cl.puertasneltume.cotizador.nucleo.api.Acciones
import cl.puertasneltume.cotizador.nucleo.api.Cambios
import cl.puertasneltume.cotizador.nucleo.api.JsonNeltume
import cl.puertasneltume.cotizador.nucleo.modelo.Cotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.Detalle
import cl.puertasneltume.cotizador.nucleo.modelo.DescuentoItem
import cl.puertasneltume.cotizador.nucleo.modelo.EstadoCotizacion
import cl.puertasneltume.cotizador.nucleo.modelo.Incompleto
import cl.puertasneltume.cotizador.nucleo.modelo.Personalizado
import cl.puertasneltume.cotizador.nucleo.modelo.Rechazo
import cl.puertasneltume.cotizador.nucleo.modelo.SolicitudItem
import cl.puertasneltume.cotizador.nucleo.reglas.descripcionEditable
import cl.puertasneltume.cotizador.nucleo.reglas.descripcionGenerada
import cl.puertasneltume.cotizador.nucleo.reglas.descripcionItem
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** Reglas del detalle del ítem: lo que se envía al guardar, con los textos de la web. */
class DetalleItemTest {
    private fun cotizacion(nombre: String): Cotizacion = JsonNeltume.decodeFromString(
        Detalle.serializer(),
        javaClass.getResource("/contrato/respuestas/$nombre.json")!!.readText(),
    ).cotizacion

    private val borrador by lazy { cotizacion("detalle-borrador") }

    /** Cambios del ítem i en el cuerpo de `editar`; null si no hay ninguno. */
    private fun cambiosDe(q: Cotizacion, i: Int, cambios: Cambios.() -> Unit): JsonObject? =
        Acciones.editar(q.id, q.actualizada, cambios)["items"]?.jsonArray
            ?.firstOrNull { it.jsonObject["indice"]!!.jsonPrimitive.content.toInt() == i }?.jsonObject?.get("cambios")?.jsonObject

    private fun preparar(q: Cotizacion, i: Int, soloPedido: Boolean = false, editar: CamposItem.() -> CamposItem): Preparado {
        val base = camposIniciales(q, i)
        return prepararCambios(q, i, base, base.editar(), soloPedido, ocultarCostos = false)
    }

    private fun Cotizacion.conItem(i: Int, cambio: SolicitudItem.() -> SolicitudItem) =
        copy(solicitudes = solicitudes.mapIndexed { j, s -> if (j == i) s.cambio() else s })

    /** El ítem 0 queda pendiente por un modelo que el catálogo no tiene (sin línea). */
    private fun pendiente(tipo: String) = borrador.copy(
        incompletos = listOf(Incompleto(0, Rechazo(tipo))),
        montos = borrador.montos.copy(lineas = borrador.montos.lineas.filter { it.indice != 0 }),
    )

    @Test fun laDescripcionAbreConElTextoQueSeVe() {
        assertEquals(descripcionEditable(borrador, 0), camposIniciales(borrador, 0).descripcion)
        assertEquals(descripcionItem(borrador, 0), camposIniciales(borrador, 0).descripcion)
    }

    @Test fun sinTocarNadaNoSeEnviaNada() {
        assertTrue(preparar(borrador, 0) { this }.vacio)
    }

    @Test fun laDescripcionEscritaSeGuarda() {
        val p = preparar(borrador, 0) { copy(descripcion = "Puerta Huilo con vidrio") }
        assertTrue(p.errores.isEmpty())
        assertEquals("Puerta Huilo con vidrio", cambiosDe(borrador, 0, p.cambios)!!["descripcion"]!!.jsonPrimitive.content)
    }

    @Test fun laDescripcionVaciaOIgualALaGeneradaVuelveANull() {
        val conTexto = borrador.conItem(0) { copy(descripcion = "Puerta a pedido") }
        val vacia = preparar(conTexto, 0) { copy(descripcion = "") }
        assertEquals(JsonNull, cambiosDe(conTexto, 0, vacia.cambios)!!["descripcion"])
        val generada = preparar(conTexto, 0) { copy(descripcion = descripcionGenerada(conTexto, 0)!!) }
        assertEquals(JsonNull, cambiosDe(conTexto, 0, generada.cambios)!!["descripcion"])
        // Sin descripción guardada, volver a la generada no cambia nada.
        assertTrue(preparar(borrador, 0) { copy(descripcion = "x") }.let { !it.vacio })
        assertTrue(preparar(borrador, 0) { copy(descripcion = descripcionGenerada(borrador, 0)!! + " ") }.vacio)
    }

    @Test fun corregirPedidoGuardaLaDescripcionPeroNoElModelo() {
        val p = preparar(borrador, 0, soloPedido = true) { copy(descripcion = "Puerta corregida", modelo = "Ranco", precio = "1") }
        val c = cambiosDe(borrador, 0, p.cambios)!!
        assertEquals("Puerta corregida", c["descripcion"]!!.jsonPrimitive.content)
        assertEquals(setOf("descripcion"), c.keys)
    }

    @Test fun modeloYMaderaSeEditanEnUnItemDelCatalogo() {
        val p = preparar(borrador, 0) { copy(modelo = "Ranco", madera = "") }
        val c = cambiosDe(borrador, 0, p.cambios)!!
        assertEquals("Ranco", c["modelo"]!!.jsonPrimitive.content)
        assertEquals(JsonNull, c["madera"])
    }

    @Test fun unEspecialNoQuedaSinNombreNiPrecio() {
        val especial = borrador.conItem(0) { copy(personalizado = Personalizado("PUERTA"), precioUnitario = 100_000) }
        val p = preparar(especial, 0) { copy(modelo = " ", madera = "", precio = "") }
        assertEquals(ERROR_NOMBRE_ESPECIAL, p.errores["modelo"])
        assertEquals(ERROR_MADERA_ESPECIAL, p.errores["madera"])
        assertEquals("Un producto personalizado necesita su precio unitario.", p.errores["precio"])
    }

    @Test fun mensajesDeErrorDeLaWeb() {
        assertEquals("La cantidad debe ser un número entero entre 1 y 10.000.", preparar(borrador, 0) { copy(cantidad = "0") }.errores["cantidad"])
        assertEquals("El precio debe ser un entero entre $1 y $100.000.000.", preparar(borrador, 0) { copy(precio = "100000001") }.errores["precio"])
        val especial = borrador.conItem(0) { copy(personalizado = Personalizado("PUERTA"), precioUnitario = 100_000) }
        assertEquals(
            "El costo de fábrica debe ser un monto entero en pesos, entre $1 y $100.000.000.",
            preparar(especial, 0) { copy(costo = "0") }.errores["costo"],
        )
    }

    @Test fun elDescuentoVacioNoSeQuitaYElEscritoSeGuarda() {
        val conDescuento = borrador.conItem(0) { copy(descuento = DescuentoItem("porcentaje", 10.0)) }
        assertTrue(preparar(conDescuento, 0) { copy(descValor = "") }.vacio)
        val p = preparar(borrador, 0) { copy(descValor = "12,5") }
        val d = cambiosDe(borrador, 0, p.cambios)!!["descuento"]!!.jsonObject
        assertEquals("porcentaje", d["tipo"]!!.jsonPrimitive.content)
        assertEquals(12.5, d["valor"]!!.jsonPrimitive.content.toDouble())
        assertEquals("El descuento no puede superar 100 %.", errorDescuentoItem("porcentaje", "120", 1000))
        assertEquals("Usa como máximo dos decimales.", errorDescuentoItem("porcentaje", "1,234", 1000))
        assertEquals("El descuento no puede superar el precio unitario ($1.000).", errorDescuentoItem("monto", "2000", 1000))
    }

    @Test fun laGananciaAbreConLaAplicadaYSoloSeEnviaSiCambia() {
        assertEquals("85", camposIniciales(borrador, 0).ganancia)
        assertTrue(preparar(borrador, 0) { copy(ganancia = "85,00") }.vacio)
        val c = cambiosDe(borrador, 0, preparar(borrador, 0) { copy(ganancia = "40") }.cambios)!!
        assertEquals(0.4, c["margen"]!!.jsonPrimitive.content.toDouble())
        assertEquals("Usar la ganancia estándar", textoVolverGanancia(borrador))
        assertEquals("Usar la ganancia de la cotización", textoVolverGanancia(borrador.copy(margenCotizacion = 0.5)))
    }

    @Test fun convertirEnEspecialConservaElPrecio() {
        val l = borrador.montos.lineas.first { it.indice == 0 }
        val c = cambiosDe(borrador, 0) { convertirEnEspecial(0, l) }!!
        assertEquals("PUERTA", c["personalizado"]!!.jsonObject["familia"]!!.jsonPrimitive.content)
        assertEquals(l.precioUnitario, c["precioUnitario"]!!.jsonPrimitive.content.toLong())
        assertEquals(155_601L, c["costoFabrica"]!!.jsonPrimitive.content.toLong())
        assertEquals(
            "¿Esta puerta lleva algo que el catálogo no tiene, como vidrio u otro espesor? Conviértela en producto especial: " +
                "conserva el precio de $287.861 y después cambias el nombre, la descripción o el precio sin que quede pendiente.",
            textoConvertir(l),
        )
    }

    @Test fun cotizarComoEspecialEnviaElPrecioEscrito() {
        val q = pendiente("modelo_desconocido")
        assertTrue(puedeCotizarEspecial(q, 0, editable = true))
        assertTrue(puedeCotizarLibre(q, 0, editable = true))
        assertFalse(puedeCotizarEspecial(q, 0, editable = false))
        val conPrecio = cambiosDe(q, 0, cotizarComo(q, 0, "120.000", libre = false).cambios!!)!!
        assertEquals("PUERTA", conPrecio["personalizado"]!!.jsonObject["familia"]!!.jsonPrimitive.content)
        assertEquals(120_000L, conPrecio["precioUnitario"]!!.jsonPrimitive.content.toLong())
        val sinPrecio = cambiosDe(q, 0, cotizarComo(q, 0, "", libre = false).cambios!!)!!
        assertEquals(setOf("personalizado"), sinPrecio.keys)
        val libre = cambiosDe(q, 0, cotizarComo(q, 0, "15000", libre = true).cambios!!)!!
        assertEquals("OTRO", libre["personalizado"]!!.jsonObject["familia"]!!.jsonPrimitive.content)
        assertEquals(ERROR_PRECIO_ESPECIAL, cotizarComo(q, 0, "", libre = true).error)
        assertEquals("Escribe el precio unitario sin IVA en pesos, entre $1 y $100.000.000.", cotizarComo(q, 0, "0", libre = false).error)
        // Una medida que no existe se cotiza como especial, pero no como ítem libre.
        val medida = pendiente("medida_no_disponible")
        assertTrue(puedeCotizarEspecial(medida, 0, editable = true))
        assertFalse(puedeCotizarLibre(medida, 0, editable = true))
        assertFalse(puedeCotizarEspecial(pendiente("faltan_datos"), 0, editable = true))
    }

    @Test fun rectificarLaMedidaComoObservacion() {
        val sinTipo = borrador.conItem(0) { copy(tipoMedida = null) }
        assertTrue(avisoRectificar(sinTipo, 0))
        assertTrue(ofreceRectificar(sinTipo, 0))
        assertFalse(avisoRectificar(borrador, 0))
        assertEquals("Ojo con la manilla Rectificar si la medida corresponde a hoja o vano.", observacionConRectificar("Ojo con la manilla"))
        assertEquals(RECTIFICAR_MEDIDA, observacionConRectificar(null))
        assertFalse(ofreceRectificar(sinTipo.conItem(0) { copy(observaciones = RECTIFICAR_MEDIDA) }, 0))
    }

    @Test fun quitarPideConfirmacionConElTextoDeLaWeb() {
        val nombre = descripcionItem(borrador, 0)
        assertEquals("¿Quitar «$nombre» de la cotización?", mensajeQuitar(borrador, 0))
        assertEquals(
            "¿Quitar «$nombre» de la cotización?\n\nSe creará un nuevo borrador; el PDF emitido se conserva.",
            mensajeQuitar(borrador.copy(estado = EstadoCotizacion.EMITIDA), 0),
        )
    }

    @Test fun elNombreDelItemEsElDeLaWeb() {
        for (nombre in listOf("detalle-borrador", "detalle-emitida", "detalle-aprobada")) {
            val q = cotizacion(nombre)
            vistaItems(q).forEach { v ->
                assertEquals(descripcionItem(q, v.indice), nombreItem(v, q))
                assertEquals(descripcionItem(q, v.indice), nombreItem(v))
            }
        }
        val sinDatos = pendiente("faltan_datos").conItem(0) { SolicitudItem() }
        assertEquals("Producto por definir", nombreItem(vistaItems(sinDatos)[0]))
    }

    @Test fun loQueLlegaDelServidorPasaSoloALoNoTocado() {
        val base = CamposItem(precio = "", descripcion = "A")
        val actual = base.copy(descripcion = "Escrita")
        val nuevo = base.copy(precio = "287861", descripcion = "B")
        val r = rebasar(actual, base, nuevo)
        assertEquals("287861", r.precio)
        assertEquals("Escrita", r.descripcion)
    }

    @Test fun todasDeHojaOVanoVaEnLaPrimeraPuerta() {
        assertEquals("Las 3 puertas pendientes:", textoTodasPendientes(listOf(1, 4, 6), 1))
        assertNull(textoTodasPendientes(listOf(1, 4, 6), 4))
        assertNull(textoTodasPendientes(listOf(1), 1))
    }

    @Test fun laTarjetaSeTitulaComoLaWeb() {
        assertEquals(descripcionItem(borrador, 0), tituloTarjeta(borrador, 0))
        assertEquals("HUIL-O-3-B", subtituloTarjeta(borrador, 0))
        assertEquals("Instalación", tituloTarjeta(borrador, 1))
        assertEquals("Otro cargo · no va a fábrica", subtituloTarjeta(borrador, 1))
        val especial = borrador.conItem(0) { copy(personalizado = Personalizado("PUERTA"), modelo = "Puerta vidriada", madera = "Roble") }
        assertEquals("Puerta vidriada", tituloTarjeta(especial, 0))
        assertEquals("Producto especial · fuera de catálogo · Roble", subtituloTarjeta(especial, 0))
        val sinNombre = especial.conItem(0) { copy(modelo = null, madera = null) }
        assertEquals("Producto personalizado", tituloTarjeta(sinNombre, 0))
        assertEquals("Producto especial · fuera de catálogo", subtituloTarjeta(sinNombre, 0))
        assertEquals("Pendiente de completar", subtituloTarjeta(pendiente("faltan_datos"), 0))
    }

    @Test fun loEscritoSinGuardarSeCuentaPorCampo() {
        val base = camposIniciales(borrador, 0)
        assertEquals(0, camposSinGuardar(base, base))
        assertEquals(0, camposSinGuardar(base, base.copy(descripcion = base.descripcion + " ")))
        assertEquals(2, camposSinGuardar(base, base.copy(descripcion = "Otra", modelo = "Ranco")))
        assertEquals(1, camposSinGuardar(base, base.copy(descTipo = "monto")))
    }

    @Test fun lasPreguntasDelDetalleSonSoloLasDelItem() {
        val dos = borrador.copy(
            incompletos = listOf(Incompleto(0, Rechazo("modelo_desconocido")), Incompleto(1, Rechazo("modelo_desconocido"))),
            montos = borrador.montos.copy(lineas = emptyList()),
        )
        val preguntas = preguntasDelItem(dos, 0)
        assertTrue(preguntas.isNotEmpty())
        assertTrue(preguntas.all { it.indices == listOf(0) })
        assertTrue(preguntasDelItem(borrador, 0).isEmpty())
    }
}
