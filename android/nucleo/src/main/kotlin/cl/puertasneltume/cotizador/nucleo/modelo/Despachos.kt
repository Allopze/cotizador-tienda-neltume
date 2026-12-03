package cl.puertasneltume.cotizador.nucleo.modelo

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

// Despachos (`GET /api/despachos`): una fila por pedido con su despacho, su facturación y su etapa. La etapa, el texto
// de lo que falta y la acción principal los calcula el servidor (src/negocio/despachos.ts): la app solo los dibuja.
// Tipos de PLAN_DESPACHOS.md §2-4.

/** Despacho de una cotización: la logística de Despachos (fecha programada a salida) y quien recibe. */
@Serializable
data class Despacho(
    val direccion: String? = null,
    val transporte: String? = null,
    val entregaComprometida: String? = null,
    val destino: String? = null,
    val valor: Long? = null,
    val huella: String? = null,
    /** Día en que se planea que salga (YYYY-MM-DD). */
    val fechaProgramada: String? = null,
    /** N° de la guía de despacho. */
    val guia: String? = null,
    /** N° de orden o de seguimiento del transportista. */
    val seguimiento: String? = null,
    /** Instante de la salida (ISO): lo fija el servidor al registrar el despacho. */
    val fechaSalida: String? = null,
    /** Quien recibe (solo la nota de Panguipulli): nombre, RUT «12345678-5» y celular «+56912345678», normalizados. */
    val recibeNombre: String? = null,
    val recibeRut: String? = null,
    val recibeTelefono: String? = null,
)

@Serializable
enum class EstadoPasoDespacho {
    @SerialName("hecho") HECHO,
    @SerialName("actual") ACTUAL,
    @SerialName("pendiente") PENDIENTE,
}

@Serializable
enum class IndicadorDespacho(val etiqueta: String) {
    @SerialName("atrasado") ATRASADO("Atrasado"),
    @SerialName("sin_guia") SIN_GUIA("Sin guía"),
    @SerialName("por_facturar") POR_FACTURAR("Por facturar"),
    @SerialName("sin_datos_facturacion") SIN_DATOS_FACTURACION("Sin datos de facturación"),
}

/** Paso en curso de un pedido, por el que se filtra. */
@Serializable
enum class EtapaFiltro(val etiqueta: String) {
    @SerialName("produccion") PRODUCCION("Producción"),
    @SerialName("lista") LISTA("Lista para despacho"),
    @SerialName("despachada") DESPACHADA("Despachada"),
    @SerialName("completada") COMPLETADA("Completada"),
    ;

    /** El valor que viaja en la API. */
    val clave: String get() = name.lowercase()
}

/**
 * La acción principal del paso en curso. `paso`: iniciar_produccion, produccion_terminada, pago (abre el pago de la
 * cotización), lista_despacho, despachada o completada. La confirmación de «despachada» trae `{transportista}`.
 */
@Serializable
data class AccionDespacho(
    val paso: String,
    val fabrica: Fabrica? = null,
    val etiqueta: String,
    val titulo: String? = null,
    val confirmacion: String? = null,
)

@Serializable
data class EtapaDespacho(
    val pasos: List<EstadoPasoDespacho>,
    /** Índice del paso en curso (1-4); 5 si todo está hecho. */
    val actual: Int,
    val clave: EtapaFiltro,
    val etiqueta: String,
    val falta: String,
    val indicadores: List<IndicadorDespacho> = emptyList(),
    val accion: AccionDespacho? = null,
) {
    /** «Producción · Falta que Santiago inicie la producción.» */
    val linea: String get() = "$etiqueta · $falta"
}

@Serializable
data class ClienteDespacho(val nombre: String? = null, val rut: String? = null, val telefono: String? = null)

@Serializable
data class NotaDespacho(
    val numero: Int,
    val fabrica: Fabrica? = null,
    val pdf: String = "",
    val fecha: String = "",
    /** pendiente, en_produccion o terminada. */
    val etapa: String = "pendiente",
    val inicioProduccion: String? = null,
    val terminoProduccion: String? = null,
)

@Serializable
data class FacturacionDespacho(
    val estado: String = "pendiente",
    val documento: TipoDocumento? = null,
    val receptor: ReceptorFacturacion? = null,
    val tipo: TipoDocumento? = null,
    val identificadorExterno: String? = null,
)

@Serializable
data class MontosDespacho(val total: Long = 0, val pagado: Long = 0, val saldo: Long = 0)

@Serializable
data class FilaDespacho(
    val id: String,
    val numero: Int? = null,
    val actualizada: String,
    val cliente: ClienteDespacho = ClienteDespacho(),
    val notas: List<NotaDespacho> = emptyList(),
    val despacho: Despacho = Despacho(),
    val facturacion: FacturacionDespacho = FacturacionDespacho(),
    val montos: MontosDespacho = MontosDespacho(),
    val estadoOperativo: EstadoOperativo,
    val aprobada: String? = null,
    val completada: String? = null,
    val etapa: EtapaDespacho,
)

@Serializable
data class RespuestaDespachos(
    val filas: List<FilaDespacho> = emptyList(),
    val total: Int = 0,
    val pagina: Int = 1,
    val porPagina: Int = 50,
    val conteos: Map<EtapaFiltro, Int> = emptyMap(),
)

/** Lo que se edita con `logistica_despacho`: fecha programada (YYYY-MM-DD), guía y seguimiento. */
data class LogisticaDespacho(val fechaProgramada: String? = null, val guia: String? = null, val seguimiento: String? = null)
