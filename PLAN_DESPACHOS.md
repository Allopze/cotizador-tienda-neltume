# Plan · Sección «Despachos» (web y app de Android)

Rama: `feat/despachos` (sale de `feat/paridad-app-web` en `2608637`). Los cinco archivos con cambios sin confirmar que
había en esa rama (`android/scripts/e2e.sh`, `ClienteHttp.kt`, `PantallaCotizar.kt`, `GuionCincoMinutosTest.kt` y
`ParidadAppWebTest.kt`) quedan en el árbol de trabajo **sin entrar en los commits de Despachos**.

## 0. Lo verificado (y lo que no calza con el pedido)

| Afirmación del pedido | Verificado en | Nota |
|---|---|---|
| `Despacho` del pedido | `src/negocio/estado.ts:32-44` | Coincide |
| Estados operativos y `etiquetaOperativo` | `src/negocio/estado.ts:54-80` | Coincide |
| `PASO_ANTERIOR` | `src/negocio/estado.ts:85-92` | Coincide |
| `despachoEditable` | `src/negocio/estado.ts:368-369` | Coincide |
| `ResumenCotizacion` sin datos de despacho | `src/negocio/estado.ts:371-414` | Coincide |
| `cambiarEstadoOperativo` | `src/servidor/servicio.ts:1716-1798` | Coincide |
| `retroceder_operacion` | `src/servidor/servicio.ts:755-781` | Va en el `switch` de `ejecutar`, no en un método aparte |
| `fechaOperacion` (rango de fechas) | `src/servidor/servicio.ts:1591-1602`, `rangoFechaOperacion` en `estado.ts:361-364` | Coincide |
| `aplicarDespacho` reconstruye el despacho campo por campo | `src/servidor/edicion.ts:142-164` | **Riesgo**: perdería los campos nuevos; hay que conservarlos ahí |
| `limpiarTexto` | `src/servidor/edicion.ts:40-43` | Coincide |
| Migración actual v31 | `src/servidor/base-datos.ts:10` (`VERSION_ESQUEMA = 31`), `:556-607` | Coincide |
| Columnas `despacho_*` | `src/servidor/almacen.ts:141-146`, lectura `:482-493`, escritura `:670-801` | Coincide |
| Respaldo del despacho | `src/servidor/persistencia-esquemas.ts:254-264` (`z.object` que **descarta** claves no declaradas) | Hay que declarar los campos nuevos |
| `PANTALLAS` | `src/app/encabezado.tsx:19-24` | Coincide |
| Botón Clientes en Historial | `src/app/historial.tsx` | `historial.tsx` tiene **658** líneas, no 760 |
| `seguimiento-operacion.tsx` | — | **499** líneas, no 522. La sección Despacho de la cotización vive en `src/app/cotizacion-panel.tsx:1500-1600` (1855 líneas) |
| `cotizar/Seguimiento.kt` | — | **430** líneas, no 706. `cotizar/Secciones.kt` tiene **460**, no 623 |
| «Siguiente acción» duplicada | web `src/app/seguimiento-operacion.tsx:236-286`; app `cotizar/Seguimiento.kt:205-232` | Coincide. Despachos no la copia: el servidor manda la acción ya resuelta (§3.3) |
| Barra inferior de 5 secciones | `android/.../navegacion/Navegacion.kt:90-105` | Coincide |
| Etiquetas de eventos en la app | `android/nucleo/.../reglas/Estado.kt:50-80` | Un evento nuevo obliga a portar su etiqueta (vectores) |
| `Modelos.kt` | 659 líneas | `Despacho` se **mueve** a `modelo/Despachos.kt` para no hacerlo crecer |
| `exigirSesion(req, { rol: 'admin' })` | `src/servidor/acceso-autenticado.ts:14-43` | 401 sin sesión, 403 sin rol |

## 1. Supuestos y decisiones (sección 4 del pedido)

1. **Una fila por pedido** (cotización `aprobada` con ≥ 1 nota vigente). La fila lista todas sus notas. Despachos parciales por fábrica: fuera de alcance (pregunta para Neltume).
2. **Sin datos duplicados**: Despachos lee la cotización. Los campos nuevos van en su `Despacho`.
3. Campos nuevos de `Despacho`: `fechaProgramada` (`YYYY-MM-DD`), `guia` (1–30), `seguimiento` (1–60), `fechaSalida` (ISO, la fija el servidor).
4. Acción nueva **`logistica_despacho`**, disponible con la cotización aprobada, ≥ 1 nota vigente y estado ≠ «completada», también **después de despachada**. `despacho` mantiene su regla (`despachoEditable`).
5. **La guía no bloquea** el despacho: sin guía la fila muestra «Sin guía».
6. **Una sola fuente para la etapa**: `etapaDespacho()` en `src/negocio/despachos.ts`. El servidor la usa al armar cada fila y entrega también la **acción principal ya resuelta** (paso, fábrica, textos de botón y confirmación). La web y la app solo dibujan. No se porta a Kotlin ni se agrega una tercera copia de «Siguiente acción».
7. **Acceso interno**: `GET /api/despachos` y `logistica_despacho` exigen `rol: 'admin'` (hoy, todas las cuentas de la tienda). Nada de Despachos va a PDF, correos ni a la integración con la fábrica (`despacho` de la nota de pedido no cambia de forma).
8. **Navegación**: web, «Despachos» entre «Historial» y «Catálogo». App: barra **Cotizar · Historial · Despachos · Catálogo · Ajustes**; «Clientes» se abre desde un botón en Historial y desde el bloque del cliente en la cotización. **Alejandro debe confirmarlo.**
9. **`fechaSalida` de pedidos ya despachados**: la migración v32 la rellena con la fecha del último evento `despachada` (sin evento, queda `null`; la fila lo dice sin fecha).
10. **Fecha de completado**: la fila trae `completada` (fecha del último evento `completada`, en la misma consulta). No se agrega columna.
11. **Filtro de etapa** = la clave del paso en curso, igual a la etiqueta que muestra la fila: `produccion` («Producción»), `lista` («Lista para despacho»), `despachada` («Despachada»), `completada` («Completada»: el paso 5 en curso y los pedidos ya completados). «Ver completados» suma los de estado `completada`.
12. **Fecha programada**: sin límite inferior (se puede anotar una fecha pasada para marcar el atraso); como máximo un año desde hoy.
13. **Orden por defecto**: atrasados primero, después fecha programada ascendente (vacías al final), después fecha de aprobación **ascendente** (lo más antiguo primero) y por último número.

## 2. Tipos TypeScript

### 2.1 `Despacho` ampliado (`src/negocio/estado.ts`)

```ts
export interface Despacho {
  direccion: string | null;
  transporte: string | null;
  entregaComprometida?: string | null;
  destino?: string | null;
  valor?: number | null;
  huella?: string | null;
  /** Día en que se planea que salga (YYYY-MM-DD). */
  fechaProgramada?: string | null;
  /** Número de la guía de despacho (no se emite: solo se anota). */
  guia?: string | null;
  /** Número de orden o de seguimiento del transportista. */
  seguimiento?: string | null;
  /** Instante de la salida (ISO): lo fija el servidor al registrar «despachada» y se borra al retroceder. */
  fechaSalida?: string | null;
}
```

Evento nuevo: `TipoEvento` suma `'logistica_despacho'`, con etiqueta **«Logística de despacho actualizada»**.

### 2.2 Etapa (`src/negocio/despachos.ts`)

```ts
export const PASOS_DESPACHO = ['nota', 'produccion', 'lista', 'despachada', 'completada'] as const;
export type ClavePasoDespacho = (typeof PASOS_DESPACHO)[number];
export const etiquetaPasoDespacho: Record<ClavePasoDespacho, string>; // Nota de pedido · Producción · Lista para despacho · Despachada · Completada
export type EstadoPasoDespacho = 'hecho' | 'actual' | 'pendiente';
export type IndicadorDespacho = 'atrasado' | 'sin_guia' | 'por_facturar' | 'sin_datos_facturacion';
export const etiquetaIndicador: Record<IndicadorDespacho, string>; // Atrasado · Sin guía · Por facturar · Sin datos de facturación
export type FiltroEtapa = Exclude<ClavePasoDespacho, 'nota'>; // produccion | lista | despachada | completada

export type PasoAccionDespacho = 'iniciar_produccion' | 'produccion_terminada' | 'pago' | 'lista_despacho' | 'despachada' | 'completada';
export interface AccionDespacho {
  paso: PasoAccionDespacho;
  fabrica: Fabrica | null;       // solo en iniciar/terminar producción
  etiqueta: string;              // texto del botón
  titulo: string | null;         // título de la confirmación (null en «pago», que abre la cotización)
  confirmacion: string | null;   // cuerpo de la confirmación
}

export interface EtapaDespacho {
  pasos: EstadoPasoDespacho[];   // siempre 5
  actual: number;                // 0-4 = índice del paso en curso; 5 = todo hecho
  clave: FiltroEtapa;            // clave del paso en curso; 'completada' si actual = 5
  etiqueta: string;              // nombre del paso en curso; «Completada» si actual = 5
  falta: string;                 // texto de la tabla 5.1
  indicadores: IndicadorDespacho[];
  accion: AccionDespacho | null; // la acción principal; null si todo está hecho
}

export interface DatosEtapa {
  estadoOperativo: EstadoOperativo;
  notas: { numero: number; fabrica: Fabrica | null; anulada: boolean; inicioProduccion: string | null; terminoProduccion: string | null }[];
  total: number;
  pagado: number;
  despacho: Despacho | null;
  facturacion: Pick<Facturacion, 'estado' | 'documento' | 'receptor'> | null;
  completada: string | null;     // ISO del evento «completada»
}

/** `hoy` en YYYY-MM-DD (hora de Chile), inyectable en las pruebas. */
export function etapaDespacho(d: DatosEtapa, hoy: string): EtapaDespacho;
/** Clave del paso en curso solo por el estado operativo (para filtrar en SQL). */
export const clavePorEstado: Record<EstadoOperativo, FiltroEtapa>;
/** dd-mm de una fecha YYYY-MM-DD o de un instante ISO (en Chile). */
export const diaMes: (fecha: string) => string;
```

Reglas de los pasos:

| # | Paso (clave) | Hecho cuando |
|---|---|---|
| 1 | `nota` | Siempre (hay ≥ 1 nota vigente) |
| 2 | `produccion` | Todas las notas vigentes con `terminoProduccion`, o estado ∈ {`saldo_pendiente`, `pagada`, `lista_despacho`, `despachada`, `completada`} |
| 3 | `lista` | Estado ∈ {`lista_despacho`, `despachada`, `completada`} |
| 4 | `despachada` | Estado ∈ {`despachada`, `completada`} |
| 5 | `completada` | Estado = `completada` |

«Falta» del paso en curso, en este orden de evaluación (el primero que aplica):

| Paso en curso | Condición | Texto exacto |
|---|---|---|
| Producción | `pagado < anticipoMinimo(total)` | `Falta pagar el anticipo: {pesos(anticipo − pagado)}.` |
| Producción | alguna terminada y alguna no | `{T} terminó; falta {P}.` (con varias: `terminaron` / `faltan`) |
| Producción | alguna sin iniciar | `Falta que {S} inicie la producción.` / `Falta que {S} inicien la producción.` |
| Producción | todas en curso | `En producción en {F} desde el {dd-mm}.` (la fecha de inicio más antigua) |
| Producción | estado `en_produccion` sin fechas por nota (dato antiguo) | `En producción en {F}.` |
| Lista para despacho | saldo > 0 | `Falta pagar el saldo: {pesos(saldo)}.` |
| Lista para despacho | saldo = 0 | `Falta marcarlo listo para despacho.` |
| Despachada | fecha programada < hoy | `Atrasado: debía salir el {dd-mm}.` |
| Despachada | sin transportista (`sinTransportista`) | `Falta indicar el transportista.` |
| Despachada | sin fecha programada | `Falta programar la fecha de salida.` |
| Despachada | fecha ≥ hoy | `Sale el {dd-mm} por {transportista}.` |
| Completada | con `fechaSalida` | `Salió el {dd-mm} por {transportista}. Falta confirmar la entrega.` |
| Completada | sin `fechaSalida` (dato antiguo sin evento) | `Salió por {transportista}. Falta confirmar la entrega.` |
| Todo hecho | con fecha | `Completada el {dd-mm}.` |
| Todo hecho | sin fecha | `Completada.` |

`{S}`, `{T}`, `{P}` y `{F}` son nombres de fábrica en el orden de `FABRICAS`, unidos con «, » y « y » («Panguipulli y Santiago»). Una nota sin fábrica se nombra «la fábrica» (`fabricaDeNota`).

Indicadores:

| Clave | Condición |
|---|---|
| `atrasado` | `fechaProgramada < hoy`, sin `fechaSalida` y estado ∉ {`despachada`, `completada`} |
| `sin_guia` | Estado ∈ {`lista_despacho`, `despachada`, `completada`} y sin `guia` |
| `por_facturar` | Estado ∈ {`despachada`, `completada`} y `facturacion.estado ≠ 'facturada'` |
| `sin_datos_facturacion` | `documento = 'factura'` y `faltanDatosFactura(receptor).length > 0` |

Acción principal (`accion`), textos idénticos a los del seguimiento (`src/app/seguimiento-operacion.tsx:161-196, 270-280`):

| Paso en curso | Condición | `paso` | `etiqueta` | `titulo` | `confirmacion` |
|---|---|---|---|---|---|
| Producción | pagado < anticipo | `pago` | `Registrar pago` | null | null |
| Producción | hay una nota sin iniciar (la primera en orden de fábricas) | `iniciar_produccion` | `Iniciar producción en {fábrica}` | `¿Iniciar producción en {fábrica}?` | varias notas: `La nota de pedido {N° x · Fábrica} pasa a «En producción»: queda registrado que el pedido entró a la fábrica de {fábrica}.` · una: `La operación pasa a «En producción»: queda registrado que el pedido entró a fábrica.` |
| Producción | hay una en producción | `produccion_terminada` | `Marcar producción terminada en {fábrica}` | `¿Producción terminada en {fábrica}?` | no es la última: `Queda registrado que {fábrica} terminó su parte. El pedido pasa a despacho cuando terminen todas las fábricas.` · última con saldo: `Queda registrado que fábrica terminó el pedido; faltan {pesos(saldo)} para poder despacharlo.` · última pagada: `Queda registrado que fábrica terminó el pedido; ya está pagado y puede prepararse el despacho.` |
| Lista para despacho | saldo > 0 | `pago` | `Registrar pago` | null | null |
| Lista para despacho | saldo = 0 | `lista_despacho` | `Marcar lista para despacho` | `¿Lista para despacho?` | `El pedido queda «Lista para despacho» y desde ahí sus pagos ya no se pueden anular.` |
| Despachada | — | `despachada` | `Registrar despacho` | `¿Registrar el despacho?` | `Queda registrada la salida con {transportista}; los datos de despacho ya no se podrán editar.` (la UI reemplaza `{transportista}` con lo escrito en el formulario) |
| Completada | — | `completada` | `Marcar como completada` | `¿Completar la operación?` | `La operación queda «Completada»; solo faltará registrar la facturación si aún no está.` |
| Todo hecho | — | null | | | |

La `confirmacion` de «Registrar despacho» viaja con el marcador literal `{transportista}`.

### 2.3 Fila y respuesta (`src/negocio/despachos.ts`)

```ts
export interface NotaDespacho {
  numero: number;
  fabrica: Fabrica | null;
  pdf: string;
  fecha: string;
  etapa: EtapaProduccion;            // 'pendiente' | 'en_produccion' | 'terminada'
  inicioProduccion: string | null;
  terminoProduccion: string | null;
}
export interface DespachoFila {        // todos los campos presentes (null si faltan)
  direccion: string | null; transporte: string | null; entregaComprometida: string | null;
  destino: string | null; valor: number | null;
  fechaProgramada: string | null; guia: string | null; seguimiento: string | null; fechaSalida: string | null;
}
export interface FilaDespacho {
  id: string;
  numero: number | null;
  actualizada: string;
  cliente: { nombre: string | null; rut: string | null; telefono: string | null };
  notas: NotaDespacho[];               // solo vigentes, en el orden de FABRICAS
  despacho: DespachoFila;
  facturacion: {
    estado: 'pendiente' | 'facturada';
    documento: TipoDocumentoTributario | null;
    receptor: ReceptorFacturacion | null;
    tipo: TipoDocumentoTributario | null;
    identificadorExterno: string | null;
  };
  montos: { total: number; pagado: number; saldo: number };
  estadoOperativo: EstadoOperativo;
  aprobada: string | null;             // fechaAprobacion
  completada: string | null;           // fecha del evento «completada»
  etapa: EtapaDespacho;
}
export type OrdenDespachos = 'prioridad' | 'pedido' | '-pedido' | 'cliente' | '-cliente' | 'salida' | '-salida' | 'etapa' | '-etapa';
export interface FiltrosDespachos {
  q?: string;                          // N° cotización, N° nota, cliente, RUT, dirección o guía
  etapa?: FiltroEtapa[];
  fabrica?: Fabrica;
  transportista?: string;              // igual sin distinguir mayúsculas
  desde?: string; hasta?: string;      // rango de fecha programada (YYYY-MM-DD, inclusive)
  atrasados?: boolean; sinGuia?: boolean; porFacturar?: boolean;
  completados?: boolean;               // suma los de estado «completada»
  orden?: OrdenDespachos;              // por omisión 'prioridad'
  pagina?: number; porPagina?: number; // 50 por omisión, máx. 200
  id?: string;                         // una sola fila (ignora los demás filtros salvo la sesión)
}
export interface RespuestaDespachos {
  filas: FilaDespacho[];
  total: number;
  pagina: number;
  porPagina: number;
  conteos: Record<FiltroEtapa, number>; // con todos los filtros salvo `etapa`
}
```

`etapa` en orden: `produccion` < `lista` < `despachada` < `completada`; dentro de la misma etapa, por la prioridad por defecto.

### 2.4 Ejemplo de `GET /api/despachos?pagina=1&porPagina=50`

```json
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
```

Errores: `400 { error: 'Filtros inválidos.', codigo: 'solicitud_invalida' }`, `401` y `403` de `exigirSesion`, `404 { error: 'No se encontró el pedido.' }` con `id` que no es un pedido. Siempre `Cache-Control: no-store`.

## 3. Acciones (`src/servidor/esquema-accion.ts`)

### 3.1 `logistica_despacho`

```ts
z.object({
  tipo: z.literal('logistica_despacho'),
  id: z.uuid(),
  actualizada: version,                       // obligatoria
  fechaProgramada: z.iso.date().nullable().optional(),
  guia: z.string().max(30).nullable().optional(),
  seguimiento: z.string().max(60).nullable().optional(),
}).strict()
```

Servidor (`src/servidor/logistica-despacho.ts`, delegado en una línea desde `servicio.ts`):
- `exigirAprobada` → si no: `ErrorConflicto(..., 'estado_invalido')`.
- Sin nota vigente: `ErrorConflicto('El pedido no tiene una nota de pedido vigente.', 'estado_invalido')`.
- Completada: `ErrorConflicto('El pedido ya está completado y su despacho no se puede cambiar.', 'estado_invalido')`.
- `verificarVersion` → `VERSION_OBSOLETA` (409).
- Textos con `limpiarTexto(valor, 30|60)`; vacío → `null`. Fecha: `> hoy + 1 año` → `ErrorUsuario('La fecha programada no puede ser más de un año después de hoy.')`.
- Sin cambios → `{ cotizacion }` **sin** evento ni cambio de `actualizada`.
- Con cambios → evento `logistica_despacho` con detalle `Fecha programada: — → 09-12-2026 · Guía: — → 12345 · Seguimiento: 987 → —`.

### 3.2 `operacion` ampliada

```ts
z.object({
  tipo: z.literal('operacion'), id: z.uuid(), actualizada: version,
  paso: z.enum(['iniciar_produccion', 'produccion_terminada', 'lista_despacho', 'despachada', 'completada']),
  fabrica: z.enum(FABRICAS).optional(),
  despacho: despachoSchema.optional(),
  fecha: z.iso.date().optional(),                  // solo con paso 'despachada'
  guia: z.string().max(30).nullable().optional(),  // solo con paso 'despachada'
  seguimiento: z.string().max(60).nullable().optional(),
}).strict()
```

- `fecha`, `guia` o `seguimiento` con otro paso → `ErrorUsuario('La fecha, la guía y el seguimiento solo se indican al registrar el despacho.')`.
- `despachada`: `fechaSalida = fechaOperacion(q, u, fecha, 'de salida')` (validada con `rangoFechaOperacion`, hoy por defecto); guarda guía y seguimiento si vienen; **un solo evento** `despachada` con `… · Salida: 02-12-2026 · Guía: 123 · Seguimiento: 456`.
- `retroceder_operacion` desde `despachada` borra `fechaSalida`; el detalle del evento suma ` · Fecha de salida borrada (02-12-2026)`.
- `aplicarDespacho` conserva `fechaProgramada`, `guia`, `seguimiento` y `fechaSalida`.

### 3.3 Por qué la acción principal viaja en la fila

La regla de «qué sigue» ya está repetida en la web y en la app. Despachos no agrega una tercera: el servidor arma
`etapa.accion` con `etapaDespacho()` y las dos interfaces solo muestran `etiqueta`, `titulo` y `confirmacion`, y
envían `operacion` con `paso` y `fabrica`, o abren el pago de la cotización cuando `paso = 'pago'`.

## 4. Kotlin (`android/nucleo/.../modelo/Despachos.kt`)

```kotlin
@Serializable data class Despacho(              // se mueve desde Modelos.kt
    val direccion: String? = null, val transporte: String? = null, val entregaComprometida: String? = null,
    val destino: String? = null, val valor: Long? = null, val huella: String? = null,
    val fechaProgramada: String? = null, val guia: String? = null, val seguimiento: String? = null,
    val fechaSalida: String? = null,
)
@Serializable enum class EstadoPasoDespacho { @SerialName("hecho") HECHO, @SerialName("actual") ACTUAL, @SerialName("pendiente") PENDIENTE }
@Serializable enum class IndicadorDespacho { @SerialName("atrasado") ATRASADO, @SerialName("sin_guia") SIN_GUIA,
    @SerialName("por_facturar") POR_FACTURAR, @SerialName("sin_datos_facturacion") SIN_DATOS_FACTURACION }
@Serializable enum class EtapaFiltro { @SerialName("produccion") PRODUCCION, @SerialName("lista") LISTA,
    @SerialName("despachada") DESPACHADA, @SerialName("completada") COMPLETADA }
@Serializable data class AccionDespacho(val paso: String, val fabrica: Fabrica? = null, val etiqueta: String,
    val titulo: String? = null, val confirmacion: String? = null)
@Serializable data class EtapaDespacho(val pasos: List<EstadoPasoDespacho>, val actual: Int, val clave: EtapaFiltro,
    val etiqueta: String, val falta: String, val indicadores: List<IndicadorDespacho> = emptyList(),
    val accion: AccionDespacho? = null)
@Serializable data class ClienteDespacho(val nombre: String? = null, val rut: String? = null, val telefono: String? = null)
@Serializable data class NotaDespacho(val numero: Int, val fabrica: Fabrica? = null, val pdf: String = "", val fecha: String = "",
    val etapa: String = "pendiente", val inicioProduccion: String? = null, val terminoProduccion: String? = null)
@Serializable data class FacturacionDespacho(val estado: String = "pendiente", val documento: TipoDocumento? = null,
    val receptor: ReceptorFacturacion? = null, val tipo: TipoDocumento? = null, val identificadorExterno: String? = null)
@Serializable data class MontosDespacho(val total: Long = 0, val pagado: Long = 0, val saldo: Long = 0)
@Serializable data class FilaDespacho(val id: String, val numero: Int? = null, val actualizada: String,
    val cliente: ClienteDespacho = ClienteDespacho(), val notas: List<NotaDespacho> = emptyList(),
    val despacho: Despacho = Despacho(), val facturacion: FacturacionDespacho = FacturacionDespacho(),
    val montos: MontosDespacho = MontosDespacho(), val estadoOperativo: EstadoOperativo, val aprobada: String? = null,
    val completada: String? = null, val etapa: EtapaDespacho)
@Serializable data class RespuestaDespachos(val filas: List<FilaDespacho> = emptyList(), val total: Int = 0,
    val pagina: Int = 1, val porPagina: Int = 50, val conteos: Map<EtapaFiltro, Int> = emptyMap())
data class FiltrosDespachos(val q: String = "", val etapa: List<EtapaFiltro> = emptyList(), val fabrica: Fabrica? = null,
    val transportista: String? = null, val desde: String? = null, val hasta: String? = null,
    val atrasados: Boolean = false, val sinGuia: Boolean = false, val porFacturar: Boolean = false,
    val completados: Boolean = false, val orden: String? = null, val id: String? = null) {
    fun parametros(pagina: Int, porPagina: Int): Map<String, String?>
    val activos: Boolean
}
```

- `ApiNeltume.despachos(filtros: FiltrosDespachos, pagina: Int = 1, porPagina: Int = 50): RespuestaDespachos`
- `Acciones.logisticaDespacho(id, actualizada, fechaProgramada: Opcional<String?>, guia: Opcional<String?>, seguimiento: Opcional<String?>)`: solo envía lo que cambia (un `null` explícito borra).
- `Acciones.operacion(..., fecha: String? = null, guia: String? = null, seguimiento: String? = null)`.
- `reglas/Estado.kt`: suma `"logistica_despacho" to "Logística de despacho actualizada"`.

## 5. Migración v32

```sql
ALTER TABLE cotizaciones ADD COLUMN despacho_fecha_programada TEXT;  -- YYYY-MM-DD
ALTER TABLE cotizaciones ADD COLUMN despacho_guia TEXT;
ALTER TABLE cotizaciones ADD COLUMN despacho_seguimiento TEXT;
ALTER TABLE cotizaciones ADD COLUMN despacho_fecha_salida TEXT;      -- ISO
UPDATE cotizaciones SET despacho_fecha_salida = (
  SELECT MAX(e.fecha) FROM eventos e WHERE e.cotizacion_id = cotizaciones.id AND e.tipo = 'despachada')
WHERE estado_operativo IN ('despachada', 'completada') AND despacho_fecha_salida IS NULL;
PRAGMA user_version = 32;
```

Cada `ADD COLUMN` solo si falta (`columnasDe`). El esquema nuevo (`crearEsquema`) pasa por las mismas migraciones.
Lectura/escritura: módulo nuevo `src/servidor/despacho-bd.ts` (`despachoDesdeFila`, `columnasDespacho`) para que
`almacen.ts` **baje** de líneas. Respaldo: `persistencia-esquemas.ts` declara los cuatro campos opcionales.
Prueba: `tests/migracion-v32.test.ts` (v31 → v32 conserva datos, rellena `fechaSalida` desde el evento, respaldo y restauración).

## 6. Tabla única de textos (web = app)

| Clave | Texto |
|---|---|
| Sección / título | `Despachos` |
| Bajada | `Pedidos con nota de pedido: despacho, facturación y estado. Solo para la tienda.` |
| Columnas | `Pedido` · `Cliente` · `Despacho a` · `Facturación` · `Transporte` · `Guía` · `Salida` · `Etapa` |
| Nota en la fila | `NP {número} · {Fábrica}` (sin fábrica: `NP {número}`) |
| Facturación | `Boleta` · `Factura · {razón social} · {RUT}` · `Sin definir` · `Facturada N° {x}` (sin número: `Facturada`) |
| Despacho sin dirección | `Sin dirección` |
| Transporte sin dato | `Sin transportista` |
| Guía | `{número}` · chip `Sin guía` |
| Salida | `Sale {dd-mm-aaaa}` · `Salió {dd-mm-aaaa}` · `—` |
| Chips | `Atrasado` · `Sin guía` · `Por facturar` · `Sin datos de facturación` |
| Pasos | `Nota de pedido` · `Producción` · `Lista para despacho` · `Despachada` · `Completada` |
| Línea de etapa | `{etiqueta} · {falta}` |
| Accesible (lector de pantalla) | `Paso {n} de 5: {etiqueta}. {falta}` · todo hecho: `Pedido completo. {falta}` |
| Búsqueda | etiqueta `Buscar` · marcador `N°, nota, cliente, RUT, dirección o guía` |
| Filtros | `Fábrica` (`Todas`) · `Transportista` (`Todos`) · `Programada desde` · `Programada hasta` · `Atrasados` · `Sin guía` · `Por facturar` · `Ver completados` · `Limpiar filtros` · `Filtros` |
| Chips de etapa | `{Paso} {conteo}` con `Producción`, `Lista para despacho`, `Despachada`, `Completada` |
| Orden | `Ordenar por {columna}` (accesible) |
| Conteo | `1 pedido` · `{n} pedidos` |
| Vacío | `No hay pedidos por despachar.` + `Los pedidos aparecen aquí cuando se genera su nota de pedido.` |
| Vacío con filtros | `Ningún pedido coincide con los filtros.` + botón `Limpiar filtros` |
| Error de carga | `No se pudo cargar Despachos.` + botón `Reintentar` |
| Paginación | `Anterior` · `Siguiente` · `Página {n} de {m}` |
| Panel | título `Pedido N° {número}` · `Cerrar` · `Abrir cotización` |
| Secciones del panel | `Etapa` · `Despacho` · `Facturación` · `Notas de pedido` · `Comentarios internos` |
| Acción secundaria | `Volver al paso anterior` (diálogo de retroceso existente, con motivo) |
| Campos de despacho | `Dirección` · `Destino` · `Transportista` · `Entrega comprometida` · `Fecha programada` · `N° de guía` · `N° de seguimiento` · `Guardar` (datos) · `Guardar logística` (fecha, guía y seguimiento: distinto, porque los dos formularios se ven juntos) |
| Ayuda de los campos | `La guía y el seguimiento se pueden anotar también después de despachar.` |
| Despacho cerrado | `El despacho ya salió: la dirección, el destino y el transportista no se cambian.` |
| Registrar despacho (formulario) | `Transportista` (obligatorio) · `Fecha de salida` (hoy por omisión) · `N° de guía (opcional)` · `N° de seguimiento (opcional)` · botón `Registrar despacho` |
| Error sin transportista (UI) | `Indica el transportista.` |
| Guardado | `Logística guardada.` |
| Sin cambios | `No hay cambios que guardar.` |
| Notas de pedido | `NP {número} · {Fábrica}` · `{etiquetaEtapa}` · botón `Ver PDF` |
| Comentarios | marcador `Escribe un comentario interno` · botón `Agregar comentario` · vacío `Sin comentarios.` |
| Facturación sin editar | `La facturación ya se registró: sus datos no se cambian.` |
| Botones de acción | ver §2.2 (`accion.etiqueta`) |
| Evento | `Logística de despacho actualizada` |
| Errores del servidor | `El pedido no tiene una nota de pedido vigente.` · `El pedido ya está completado y su despacho no se puede cambiar.` · `La fecha programada no puede ser más de un año después de hoy.` · `La fecha, la guía y el seguimiento solo se indican al registrar el despacho.` · `La fecha de salida …` (los de `fechaOperacion`) |
| Ayuda (sección nueva) | título `Despachos` y los pasos que explica el mensaje a Paula y Paulette (§10 del informe) |

Formato: montos con `pesos()`; `dd-mm-aaaa` con `fechaChilena(fechaLocal(…))`; `dd-mm` con `diaMes()`.

## 7. Reparto de archivos

| Dueño | Archivos |
|---|---|
| **Coordinador (Fase 0-1 y 3)** | `PLAN_DESPACHOS.md`, `INFORME_DESPACHOS.md`, `src/negocio/despachos.ts`, `tests/despachos-etapa.test.ts`, `src/negocio/estado.ts`, `src/servidor/esquema-accion.ts`, `src/servidor/edicion.ts` (`aplicarDespacho`), `src/servidor/base-datos.ts` (v32), `src/servidor/despacho-bd.ts`, `src/servidor/almacen.ts` (solo la extracción del despacho), `src/servidor/persistencia-esquemas.ts`, `tests/migracion-v32.test.ts`, `tests/migracion-v31.test.ts` (versión), `android/nucleo/**` (modelos, API, acciones, `Estado.kt`, pruebas y recursos de contrato), `android/scripts/contrato.mjs`, `tests/vectores-movil.test.ts` y `tests/esquema-movil.test.ts` (regenerados) |
| **SD-1 · Servidor** | `src/servidor/logistica-despacho.ts`, `src/servidor/repositorio-despachos.ts`, `src/app/api/despachos/**`, la delegación en `src/servidor/servicio.ts` (con extracción: balance ≤ 0), `src/servidor/almacen.ts` si la consulta lo necesita (balance ≤ 0), `tests/despachos-*.test.ts` (salvo `despachos-etapa`) |
| **SD-2 · Web** | `src/app/despachos/**`, `src/app/despachos.css`, `src/app/logistica-despacho.tsx` (componente compartido con el seguimiento), `src/app/encabezado.tsx` (entrada), `src/app/cotizacion-panel.tsx` y/o `src/app/seguimiento-operacion.tsx` (conexión con extracción, balance ≤ 0), `src/app/ayuda/page.tsx`, `tests/despachos.e2e.ts`, `scripts/e2e-paralelo.mjs` si corresponde, `tests/pantallas.ss.ts` (capturas de Despachos) |
| **SD-3 · App** | `android/app/.../despachos/**`, `navegacion/Navegacion.kt`, `cotizar/LogisticaDespacho.kt` (nuevo, usado en `cotizar/Seguimiento.kt` o donde viva la sección Despacho, con extracción), `historial/PantallaHistorial.kt` (botón Clientes), `ayuda/PantallaAyuda.kt`, `diseno/Iconos.kt` (solo el ícono), `app/src/test/.../CapturasDespachosTest.kt`, `app/src/androidTest/.../DespachosTest.kt` |

Un archivo, un dueño. Lo que un subagente necesite de un archivo ajeno lo pide en su informe.

## 8. Orden de trabajo

1. Fase 1 (coordinador): etapa + prueba de tabla, tipos, esquema, migración v32 + prueba, persistencia, núcleo Kotlin, vectores y esquema regenerados. Commit `feat: base de Despachos (tipos, etapa, migración v32 y contratos)`.
2. Fase 2 en paralelo (SD-1, SD-2, SD-3) contra este plan y el JSON de §2.4.
3. Fase 3: integración, contrato regenerado (`npm run movil:servidor` + `npm run movil:contrato`), suites completas, capturas, `wc -l`.
