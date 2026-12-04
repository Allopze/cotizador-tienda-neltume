package cl.puertasneltume.cotizador.despachos

import cl.puertasneltume.cotizador.nucleo.api.FiltrosDespachos
import cl.puertasneltume.cotizador.nucleo.api.JsonNeltume
import cl.puertasneltume.cotizador.nucleo.modelo.Despacho
import cl.puertasneltume.cotizador.nucleo.modelo.EtapaFiltro
import cl.puertasneltume.cotizador.nucleo.modelo.FacturacionDespacho
import cl.puertasneltume.cotizador.nucleo.modelo.Fabrica
import cl.puertasneltume.cotizador.nucleo.modelo.NotaDespacho
import cl.puertasneltume.cotizador.nucleo.modelo.ReceptorFacturacion
import cl.puertasneltume.cotizador.nucleo.modelo.RespuestaDespachos
import cl.puertasneltume.cotizador.nucleo.modelo.TipoDocumento
import cl.puertasneltume.cotizador.nucleo.reglas.textoFacturacionFila
import cl.puertasneltume.cotizador.nucleo.reglas.textoFacturada
import cl.puertasneltume.cotizador.nucleo.reglas.textoNotaFila
import cl.puertasneltume.cotizador.nucleo.reglas.textoSalida
import org.junit.Test
import kotlin.test.assertEquals

/** Textos de la fila de Despachos contra la tabla de PLAN_DESPACHOS.md §6 (los mismos de la web). */
class DespachosTextosTest {
    @Test fun ejemploDelPlan() {
        val r = JsonNeltume.decodeFromString(RespuestaDespachos.serializer(), EJEMPLO_DESPACHOS)
        val f = r.filas.single()
        assertEquals("Producción · Santiago terminó; falta Panguipulli.", f.etapa.linea)
        assertEquals("Paso 2 de 5: Producción. Santiago terminó; falta Panguipulli.", textoAccesibleEtapa(f.etapa))
        assertEquals(listOf("NP 577 · Panguipulli", "NP 59 · Santiago"), f.notas.map(::textoNotaFila))
        assertEquals(listOf("Sin iniciar", "Producción terminada"), f.notas.map(::etapaNota))
        assertEquals("Factura · Constructora Lingue SpA · 76.543.210-3", textoFacturacionFila(f.facturacion))
        assertEquals("Los Robles 1, Temuco", textoDireccion(f.despacho))
        assertEquals("Starken", textoTransporte(f.despacho))
        assertEquals("Sale 09-12-2026", textoSalida(f.despacho))
        assertEquals(1, r.conteos[EtapaFiltro.PRODUCCION])
        assertEquals("1 pedido", conteoPedidos(r.total))
        assertEquals("Pedido N° 412", tituloPedido(f.numero))
    }

    @Test fun facturacion() {
        assertEquals("Sin definir", textoFacturacionFila(FacturacionDespacho()))
        assertEquals("Boleta", textoFacturacionFila(FacturacionDespacho(documento = TipoDocumento.BOLETA)))
        assertEquals("Factura", textoFacturacionFila(FacturacionDespacho(documento = TipoDocumento.FACTURA, receptor = ReceptorFacturacion())))
        // Ya facturada, la tarjeta sigue diciendo qué documento es y agrega «Facturada N° …» debajo, como la web.
        val facturada = FacturacionDespacho(estado = "facturada", documento = TipoDocumento.FACTURA, identificadorExterno = "1234")
        assertEquals("Factura", textoFacturacionFila(facturada))
        assertEquals("Facturada N° 1234", textoFacturada(facturada))
        assertEquals("Facturada", textoFacturada(FacturacionDespacho(estado = "facturada")))
        assertEquals(null, textoFacturada(FacturacionDespacho()))
    }

    @Test fun partesDelArchivo() = assertEquals(
        "Hay 7.300 pedidos con estos filtros y un archivo de Excel admite 5.000. Descárgalos en 2 partes, en el orden del listado, " +
            "o acota «Programada desde» y «Programada hasta» para un archivo por período.",
        textoPartesDespachos(7300, 2),
    )

    @Test fun limpiarFiltrosCuentaVerCompletados() {
        assertEquals(false, FiltrosDespachos(orden = "salida").activos)
        assertEquals(true, FiltrosDespachos(completados = true).activos)
    }

    @Test fun despachoYSalida() {
        assertEquals("Sin dirección", textoDireccion(Despacho()))
        assertEquals("Sin transportista", textoTransporte(Despacho(transporte = "Otro")))
        assertEquals("—", textoSalida(Despacho()))
        // La salida registrada manda sobre la programada; el instante se lee en Chile.
        assertEquals("Salió 01-12-2026", textoSalida(Despacho(fechaProgramada = "2026-12-09", fechaSalida = "2026-12-01T18:30:00.000Z")))
        assertEquals("Salió 01-12-2026", textoSalida(Despacho(fechaSalida = "2026-12-02T02:00:00.000Z")))
    }

    @Test fun notaSinFabrica() = assertEquals("NP 12", textoNotaFila(NotaDespacho(12, fabrica = null)))

    @Test fun confirmacionDelDespacho() = assertEquals(
        "Queda registrada la salida con Starken; los datos de despacho ya no se podrán editar.",
        confirmacionConTransportista("Queda registrada la salida con {transportista}; los datos de despacho ya no se podrán editar.", " Starken "),
    )

    @Test fun orden() {
        assertEquals("salida", siguienteOrden(null, "salida"))
        assertEquals("-salida", siguienteOrden("salida", "salida"))
        assertEquals(null, siguienteOrden("-salida", "salida"))
        assertEquals("pedido", siguienteOrden("-salida", "pedido"))
    }

    @Test fun completo() {
        val f = JsonNeltume.decodeFromString(RespuestaDespachos.serializer(), EJEMPLO_DESPACHOS).filas.single()
        val e = f.etapa.copy(actual = 5, etiqueta = "Completada", falta = "Completada el 03-12.", accion = null)
        assertEquals("Pedido completo. Completada el 03-12.", textoAccesibleEtapa(e))
        assertEquals(Fabrica.PANGUIPULLI, f.etapa.accion?.fabrica)
    }
}

/** La respuesta de ejemplo de `GET /api/despachos` (PLAN_DESPACHOS.md §2.4). */
const val EJEMPLO_DESPACHOS = """
{
  "filas": [
    {
      "id": "0b6a6f6e-4b8f-4c1d-9a63-2f1f7c2f9a10",
      "numero": 412,
      "actualizada": "2026-12-02T15:04:11.218Z",
      "cliente": { "nombre": "Constructora Lingue SpA", "rut": "76.543.210-3", "telefono": "+56 9 8765 4321" },
      "notas": [
        { "numero": 577, "fabrica": "panguipulli", "pdf": "nota-577-panguipulli.pdf", "fecha": "2026-11-28T13:10:00.000Z",
          "etapa": "pendiente", "inicioProduccion": null, "terminoProduccion": null },
        { "numero": 59, "fabrica": "santiago", "pdf": "nota-59-santiago.pdf", "fecha": "2026-11-28T13:10:00.000Z",
          "etapa": "terminada", "inicioProduccion": "2026-11-29T12:00:00.000Z", "terminoProduccion": "2026-12-01T18:30:00.000Z" }
      ],
      "despacho": {
        "direccion": "Los Robles 1, Temuco", "transporte": "Starken", "entregaComprometida": "Semana del 8 de diciembre",
        "destino": "Temuco", "valor": 25000, "fechaProgramada": "2026-12-09", "guia": null, "seguimiento": null, "fechaSalida": null
      },
      "facturacion": {
        "estado": "pendiente", "documento": "factura",
        "receptor": { "razonSocial": "Constructora Lingue SpA", "rut": "76.543.210-3", "giro": "Construcción",
                      "direccion": "Los Robles 1", "comuna": "Temuco", "correo": "dte@lingue.cl" },
        "tipo": null, "identificadorExterno": null
      },
      "montos": { "total": 1190000, "pagado": 595000, "saldo": 595000 },
      "estadoOperativo": "en_produccion",
      "aprobada": "2026-11-27T14:00:00.000Z",
      "completada": null,
      "etapa": {
        "pasos": ["hecho", "actual", "pendiente", "pendiente", "pendiente"],
        "actual": 1,
        "clave": "produccion",
        "etiqueta": "Producción",
        "falta": "Santiago terminó; falta Panguipulli.",
        "indicadores": [],
        "accion": {
          "paso": "iniciar_produccion", "fabrica": "panguipulli", "etiqueta": "Iniciar producción en Panguipulli",
          "titulo": "¿Iniciar producción en Panguipulli?",
          "confirmacion": "La nota de pedido N° 577 · Panguipulli pasa a «En producción»: queda registrado que el pedido entró a la fábrica de Panguipulli."
        }
      }
    }
  ],
  "total": 1,
  "pagina": 1,
  "porPagina": 50,
  "conteos": { "produccion": 1, "lista": 0, "despachada": 0, "completada": 0 }
}
"""
