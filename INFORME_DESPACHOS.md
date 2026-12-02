# Informe · Sección «Despachos» (web y app de Android)

Rama `feat/despachos`, sin push ni deploy. Plan y contratos en `PLAN_DESPACHOS.md`.

## 1. Resumen

«Despachos» lista, en la web y en la app, los pedidos con nota de pedido. Cada pedido muestra la dirección de
despacho, a quién y cómo se factura, el transportista, la guía, la fecha de salida y la etapa en 5 pasos con lo que
falta. Desde la misma sección se avanza el pedido: producción por fábrica, lista para despacho, registrar el
despacho y completar. También se anotan la fecha programada, la guía y el número de seguimiento, que se pueden
agregar después de despachar.

La regla de la etapa existe en un solo lugar (`src/negocio/despachos.ts`). El servidor la aplica a cada fila y la web
y la app solo dibujan lo que reciben, incluida la acción principal con sus textos de confirmación. No se agregó una
tercera copia de «Siguiente acción». Nada de Despachos va a los PDF, al cliente ni a la fábrica.

Commits (`git log --oneline 2608637..HEAD`):

| Commit | Qué |
|---|---|
| `1beb657` | Base: tipos, etapa, migración v32, persistencia, núcleo Android, plan |
| `8c21c93` | Servidor: `GET /api/despachos`, `logistica_despacho`, salida al despachar, CSV |
| `73fe774` | App de Android |
| `cfaee1b` | Web |
| `9e67c23` | Contrato de la app con respuestas reales; `e2e.sh` compila `/api/despachos` |
| `095da54` | «Guardar logística», `estado.ts` sin crecer y prueba de fecha estable |
| `7947893` | La ficha relee el pedido al abrirse (web y app); la E2E de la app pasa |
| (este) | `INFORME_DESPACHOS.md` |
| `8fe0cd1`, `2e94c54` | **No son de Despachos.** Otra sesión los hizo en esta rama durante el trabajo (los cambios que había sin confirmar al empezar y la prueba de `NELTUME_MOVIL_URL`) |

## 2. Lo construido

### 2.1 Regla única de la etapa (`src/negocio/despachos.ts`)
- `etapaDespacho(datos, hoy)` (`src/negocio/despachos.ts:207`) calcula:
  - los 5 pasos;
  - el paso actual, con su clave y su etiqueta;
  - el texto «falta» de la tabla del plan;
  - los indicadores (`:191`): Atrasado, Sin guía, Por facturar y Sin datos de facturación;
  - la acción principal, con sus textos de botón y confirmación (`accionProduccion` en `:148`).
- `clavePorEstado` (`:96`) permite filtrar y contar por etapa en SQL.
- Hay ayudas de texto compartidas para la fila: `textoFacturacionFila` (`:369`), `textoFacturada`, `textoSalida` y `textoNotaFila`.

### 2.2 Datos y persistencia
- `Despacho` suma `fechaProgramada`, `guia`, `seguimiento` y `fechaSalida` (`src/negocio/estado.ts:34-41`).
- Evento nuevo «Logística de despacho actualizada» (`src/negocio/estado.ts:459`).
- `aplicarDespacho` conserva esos campos (`logisticaDe`, `src/servidor/edicion.ts:142`). Sin eso, editar la dirección los habría borrado.
- **Migración v32** (`src/servidor/migraciones-recientes.ts:81`):
  - Agrega 4 columnas `despacho_*`.
  - Rellena la salida de los pedidos ya despachados con la fecha de su último evento «despachada».
  - Las migraciones v30 y v31 salieron de `base-datos.ts` a este módulo.
- `src/servidor/despacho-bd.ts:32,51`: la lectura y escritura del despacho en un solo lugar, usado por `almacen.ts`.
- Respaldo de los campos nuevos: `src/servidor/persistencia-esquemas.ts:263`.

### 2.3 Servidor
- **Acción `logistica_despacho`**:
  - Esquema en `src/servidor/esquema-accion.ts:357`; lógica en `src/servidor/logistica-despacho.ts:40`.
  - Exige una cuenta administradora, la cotización aprobada, una nota vigente, que no esté completada y la versión.
  - Si no cambia nada, responde sin dejar evento.
  - Si cambia algo, deja un evento con el antes y el después.
- **`operacion` con «despachada»** (`src/servidor/operacion.ts:44`):
  - Fija la fecha de salida y guarda la guía y el seguimiento, todo en el mismo evento (`:102`).
  - Rechaza `fecha`, `guia` o `seguimiento` en otro paso (`:36`).
  - Al volver desde «Despachada» se borra la salida y el evento lo registra (`:170`).
  - `cambiarEstadoOperativo` y el retroceso salieron de `servicio.ts` (delegaciones en `servicio.ts:752,762,767`).
- **`GET /api/despachos`** (`src/app/api/despachos/route.ts:44`, `exigirSesion(req, { rol: 'admin' })` en `:45`):
  - Repositorio en `src/servidor/repositorio-despachos.ts:257`.
  - Filtros, 9 órdenes (prioridad por omisión), paginación de 50 (máximo 200), conteos por etapa e `id`.
  - Sin N+1: 3 consultas por página (4 con filtro de etapa), revisadas con `EXPLAIN QUERY PLAN`. Todas usan índices; no hizo falta uno nuevo.
- **CSV** (segunda prioridad, hecho): `?formato=csv&parte=N`, con el mismo mecanismo de partes que Historial (`src/servidor/exportar-despachos.ts`).

### 2.4 Web
- **Navegación**: «Despachos» entre Historial y Catálogo (`src/app/encabezado.tsx:22`). Con cinco pantallas, la navegación cabe a 320 px gracias a una regla en `src/app/responsive.css:364-371`.
- **Pantalla** (`src/app/despachos/pantalla-despachos.tsx:63`):
  - Filtros en la URL (`src/app/despachos/filtros.ts`).
  - Fila de tabla y tarjeta: `src/app/despachos/fila-despacho.tsx:125,183`.
  - Los 5 puntos con la línea «etapa · falta»: `src/app/despachos/etapa-puntos.tsx:19`.
  - Tarjetas bajo 900 px: entre 640 y 900 la tabla de 8 columnas no cabe sin scroll lateral.
- **Panel de gestión** (`src/app/despachos/panel-despacho.tsx:44`):
  - Etapa con su acción principal, «Registrar despacho» y «Volver al paso anterior» (`etapa-gestion.tsx:27,105`).
  - Despacho (`datos-despacho.tsx:32`) y facturación (`facturacion-despacho.tsx:34`), que reutiliza `receptor-facturacion.tsx`.
  - Notas con su PDF, comentarios, actividad y «Abrir cotización».
- **Componente compartido** `src/app/logistica-despacho.tsx:48`: lo usan el panel y la sección Despacho de la cotización. Esa sección salió de `cotizacion-panel.tsx` a `src/app/despacho-cotizacion.tsx:31` y se usa en `cotizacion-panel.tsx:1452`.
- **Ayuda**: sección «Despachos» (`src/app/ayuda/page.tsx:181`).

### 2.5 App de Android
- **Núcleo**:
  - Modelos en `nucleo/.../modelo/Despachos.kt`; `Despacho` salió de `Modelos.kt`, que bajó a 649 líneas.
  - Filtros en `nucleo/.../api/FiltrosDespachos.kt`.
  - `ApiNeltume.despachos` y `filaDespacho`.
  - `Acciones.logisticaDespacho` envía solo lo que cambió; `Acciones.operacion` acepta fecha, guía y seguimiento.
  - La etiqueta del evento nuevo está en `reglas/Estado.kt`.
- **Navegación**:
  - Barra Cotizar · Historial · Despachos · Catálogo · Ajustes (`navegacion/Navegacion.kt:96`), con una pila propia para Despachos (`:204`).
  - Clientes pasa a ser una ruta (`:81`). Se abre con el botón de Historial (`historial/PantallaHistorial.kt:118`) o desde el cliente de la cotización, y tiene «Volver».
- **Pantalla** (`despachos/PantallaDespachos.kt:53`):
  - Tarjeta en `TarjetaDespacho.kt:69`; puntos y línea en `EtapaDespacho.kt:63,80`.
  - Filtros (`FiltrosDespachos.kt:66`) y chips de etapa con conteo (`:49`).
  - Tirar para refrescar, vacío y errores con «Reintentar».
- **Ficha** (`despachos/HojaGestionDespacho.kt:63`):
  - Acción principal; «Registrar despacho» en `DialogosDespacho.kt:64`.
  - Despacho, facturación, notas y comentarios en `FichaSecciones.kt:63,106,145,164`.
- **Logística compartida**: `cotizar/LogisticaDespacho.kt`, usada por la ficha y la sección Despacho de la cotización (`cotizar/Secciones.kt:231`). Starken salió de `Secciones.kt` a `cotizar/CotizarStarken.kt`.
- **Ayuda**: `ayuda/PantallaAyuda.kt:84-91`.

## 3. Decisiones (supuestos aplicados)

1. **Una fila por pedido**, no por nota. La fila muestra todas sus notas.
2. **La guía no bloquea el despacho.** Sin guía, la fila muestra «Sin guía».
3. **Sin despachos parciales por fábrica.**
4. **Acceso interno**: `GET /api/despachos` exige cuenta administradora (hoy son todas las de la tienda). `logistica_despacho` la exige dentro del servicio y responde 403 `sin_permiso` si falta.
5. **La logística se edita hasta completar**, también después de despachar. Dirección, destino y transportista se editan solo hasta despachar, igual que antes.
6. **Filtro de etapa = el paso en curso**, con el mismo nombre que muestra la fila. Producción, Lista para despacho, Despachada y Completada; esta última incluye el paso 5 en curso y los pedidos completados.
7. **Orden por omisión**: atrasados, fecha programada (las vacías al final), aprobación más antigua y número.
8. **Fecha programada sin mínimo**, para poder marcar un atraso, y como máximo un año desde hoy.
9. **Desviaciones del plan:**
   - El botón de la logística dice **«Guardar logística»** (en el plan decía «Guardar»). Los dos formularios se ven juntos y dos «Guardar» confundían; la prueba de aceptación lo detectó.
   - **«Registrar pago» abre la cotización, no su formulario de pago.** No hay un ancla para eso, y agregarla obliga a tocar `cotizador.tsx` (2121 líneas).
   - La app pagina de forma continua, como su Historial, sin «Anterior · Siguiente».
   - La web pasa a tarjetas bajo 900 px y no bajo 640.

## 4. Pruebas

Todas las corridas sin filtros por nombre.

| Suite | Resultado |
|---|---|
| `npm run typecheck` | Sin errores |
| `npm run lint` | 0 errores. 2 avisos que ya estaban: `src/app/dialogo.tsx:27` y `tests/notas-por-fabrica.test.ts:122` |
| `npx vitest run` (unitarias) | **123 archivos, 1796 pruebas, todas pasan** |
| E2E web (`npm run test:e2e:paralelo`) | Ver §4.1 |
| `./gradlew :nucleo:test` | 12/12 (incluye contrato, esquema y vectores) |
| `./gradlew :app:testDebugUnitTest` | 118/118 (incluye 11 capturas Roborazzi y `DespachosTextosTest`) |
| `./gradlew :app:assemblePruebaR8` | BUILD SUCCESSFUL |
| `sh android/scripts/e2e.sh` | Ver §4.2 |

Pruebas nuevas:
- `tests/despachos-etapa.test.ts`: 28 casos de tabla.
  - Estados: todos los operativos.
  - Fábricas: una y dos.
  - Pagos: anticipo bajo, saldo y pagado completo.
  - Transportista: con, sin y «Otro».
  - Fecha programada: ayer, hoy y mañana, con «hoy» inyectado.
  - Además: indicadores y acción principal.
- `tests/migracion-v32.test.ts`: 3 pruebas (migración, forma del despacho y respaldo con restauración).
- Servidor, 33 pruebas:
  - `tests/despachos-servidor.test.ts` (15)
  - `tests/despachos-listado.test.ts` (12)
  - `tests/despachos-ruta.test.ts` (4)
  - `tests/despachos-exportar.test.ts` (2)
  - Cubren validación, versión, sin cambios sin evento, antes y después, cada rechazo, filtros, órdenes, paginación, conteos, `id`, 401 y 403.
- `tests/despachos.e2e.ts` (web): el guion de 14 pasos y los filtros en la URL.
- App:
  - `CapturasDespachosTest.kt` (11 capturas) y `despachos/DespachosTextosTest.kt` (7).
  - La E2E `androidTest/.../DespachosTest.kt`.
  - `ContratoTest.despachosSeLeenConLosModelosDeLaApp`.
- Ajustadas por cambios intencionales:
  - `tests/operacion.test.ts` y `tests/plan-fase3.test.ts`: la salida en la actividad.
  - `tests/fase4-interfaz.test.ts`: 6 enlaces en el encabezado.
  - `tests/migracion-v31.test.ts`: la versión es ≥ 31.
  - `OperacionTest.kt`: la fecha sale del contrato.

### 4.1 E2E web
`npm run test:e2e:paralelo`: **flujos-1 22 pasan · flujos-2 76 pasan · aceptación 14 pasan y 1 omitida** (la
prueba de WebKit `movil.e2e.ts:89`, que ya venía omitida). Dentro de flujos-2:
- `despachos.e2e.ts:30`, «Despachos: un pedido de dos fábricas, de la producción a completado y vuelta atrás», que recorre los 14 pasos.
- `despachos.e2e.ts:237`, «filtros en la URL».

Esta corrida pasa tras dos correcciones:
- **Fallo real de aceptación**: la sección Despacho tenía dos botones «Guardar». Se corrigió con «Guardar logística» (`095da54`).
- **Servidores que no arrancan**: dos corridas se cayeron sin ejecutar ninguna prueba, porque `next dev` se detenía al arrancar para mostrar el aviso de seguridad de Next.js (§7). Al repetir arrancaron y pasaron.

### 4.2 E2E de la app
`sh android/scripts/e2e.sh` en el emulador `neltume_pixel` (Android 17), con el servidor de pruebas: **3/3 pasan**.
Son `DespachosTest.pedidoDeDosFabricasHastaCompletarYVolver`, `GuionCincoMinutosTest` y `ParidadAppWebTest`, y además
pasa la verificación del PDF de la revisión (`scripts/e2e-movil-pdf.ts`).

Para llegar a verde hubo tres cambios:
- `DespachosTest` usaba un producto que no está en el catálogo de `data/test-movil`; ahora usa `HUIL-O-2-B`.
- **Error de producto, en la web y en la app**: la ficha se abría con la fila tal como estaba en el listado. Si la otra persona ya había avanzado el pedido, mostraba una acción que ya no correspondía. Ahora relee la fila al abrirse (commit «la ficha de Despachos relee el pedido al abrirse»).
- La prueba desliza la fila de chips hasta «Ver completados», que en un teléfono angosto queda fuera de la pantalla.

En la app, los pasos 3, 5, 7, 8 y 9 se preparan por API (pagos, Santiago y la fecha programada). La acción
principal de la ficha empieza siempre por Panguipulli, y el calendario de Material no se puede manejar de forma
estable en una prueba. El resto del guion se hace tocando la pantalla: Panguipulli, «Marcar lista para despacho»,
el transportista, «Registrar despacho», la guía y el seguimiento, la búsqueda por guía, completar, «Ver
completados» y volver al paso anterior con motivo. Que la actividad registró el retroceso se comprueba con
`api.detalle`.

## 5. Capturas

- Web, escritorio y teléfono (`npm run ss`, 64 capturas, todas generadas; incluye el escritorio): `capturas/escritorio/30-despachos.png`, `31-despachos-filtros.png`, `32-despachos-panel.png` y los mismos en `capturas/telefono/`.
- App (Roborazzi), en `android/app/build/capturas/`:
  - `despachos-vacio-360.png`
  - `despachos-filas-360.png`, `despachos-filas-320.png`, `despachos-filas-oscuro.png`
  - `despachos-filtros-360.png`, `despachos-hoja-filtros-360.png`
  - `despachos-sin-coincidencias-360.png`, `despachos-error-360.png`
  - `despachos-ficha-produccion-360.png`, `despachos-ficha-despachada-360.png`, `despachos-ficha-lista-320.png`

Comparación con la referencia:
- Calza: la tabla limpia con separadores finos y el N° en monoespaciada.
- Calzan los 5 puntos unidos por un trazo: ✓ sobre círculo lleno, anillo en el actual, círculo vacío gris.
- Calza la línea «Producción · Falta que Santiago inicie la …» con elipsis.
- Calzan los chips discretos con punto ámbar, las fechas `dd-mm-aaaa` y el ícono de fila a la derecha.
- Sin desbordes a 320 px en la web ni a 320 dp en la app.

## 6. Tamaños

Archivos grandes, desde `2608637` (inicio de la rama) hasta el final:

```
src/servidor/servicio.ts            2443 -> 2336
src/servidor/almacen.ts             2043 -> 2024
src/servidor/base-datos.ts          1280 -> 1213
src/app/cotizacion-panel.tsx        1855 -> 1696
src/negocio/estado.ts                516 ->  516
src/app/historial.tsx                658 ->  658
src/app/seguimiento-operacion.tsx    499 ->  499
src/app/cotizador.tsx               2121 -> 2121
cotizar/Seguimiento.kt               430 ->  430
cotizar/Secciones.kt                 460 ->  286
cotizar/CotizadorViewModel.kt        874 ->  874
nucleo/modelo/Modelos.kt             659 ->  649
```

Ningún archivo nuevo pasa de 500. Los que pasan de 300:
- `src/app/despachos.css` (473)
- `src/negocio/despachos.ts` (386)

Ningún archivo grande creció.

## 7. Riesgos y pendientes

- **Next.js: resuelto.** Pasó de 16.4.3 a 16.4.6, el último parche de la línea 16.4, que corrige los siete avisos de seguridad que afectaban de 16.0.0 a 16.4.4 (§9). `next dev` ya no se detiene para avisarlo.
- **`fechaSalida` de pedidos antiguos.** La migración la toma del último evento «despachada». Un pedido despachado antes de que existiera ese evento queda sin fecha, y la fila dice «Salió por {transportista}.».
- **Etapa por estado.** El filtro y los conteos usan el estado operativo guardado. Un dato inconsistente (todas las notas terminadas pero el estado aún «En producción») se filtraría como Producción. El flujo normal no produce ese caso.
- **Correlativos en E2E secuencial.** `despachos.e2e.ts` emite y genera notas por su cuenta. En una corrida de un solo grupo (`workers=1`) puede mover los números que espera `flujo.e2e.ts`; ya pasa hoy con `facturacion.e2e.ts`. En `test:e2e:paralelo` va en el grupo independiente.
- **Ícono: resuelto.** Despachos tiene ícono propio en la app, `package-check` de Lucide, generado con `android/scripts/iconos-lucide.mjs`. El camión sigue en la sección Despacho de la cotización y en Starken.
- **CSV: resuelto.** «Exportar CSV» está en la web y en la app, con los filtros y el orden de la pantalla y por partes si el listado pasa de 5.000 (§9).

## 8. Paridad de Despachos entre la web y la app (cierre)

Después del informe se comparó Despachos de la web con el de la app, pantalla por pantalla. Se trajo `feat/paridad-app-web` a esta rama con un merge sin conflictos. Ese merge además arregla la ficha, que importaba de `cotizar/operacion` dos reglas del receptor que la paridad había llevado al núcleo. Luego se cerraron nueve diferencias, todas en la app; la web solo cambió para compartir dos textos.

| # | Diferencia | Ahora |
|---|---|---|
| 1 | La ficha no tenía «Actividad» (web: `src/app/despachos/panel-despacho.tsx:205`) | «Actividad» plegada al final, con los eventos del detalle que la ficha ya lee (`despachos/HojaGestionDespacho.kt`) |
| 2 | Los indicadores no se veían en la ficha (web: `etapa-gestion.tsx:63-69`) | Chips bajo la etapa (`HojaGestionDespacho.kt`) |
| 3 | El receptor de la factura partía vacío (web: `facturacion-despacho.tsx:43-45`) | Parte con los datos del cliente (`receptorDesdeCliente`). El botón «Guardar datos de facturación» aparece solo con cambios, con «Cambios sin guardar», y la regla de cambios es la de la web. Se quitó el aviso «Faltan datos para facturar», que la web no tiene en Despachos (`despachos/FichaSecciones.kt`) |
| 4 | Ya facturada, la ficha no mostraba el receptor | «Facturada N° …» y el receptor guardado (`ResumenReceptor`) |
| 5 | A la tarjeta le faltaban la entrega comprometida y la dirección del receptor | `textoBajoDespacho` y `lugarReceptorFila` (`despachos/TarjetaDespacho.kt`). Las notas se separan con « · », como en la web |
| 6 | Ya facturada, la tarjeta cambiaba «Factura · razón social · RUT» por «Facturada N° …» | Muestra las dos líneas, como la web |
| 7 | «Limpiar filtros» dejaba «Ver completados» encendido | Lo apaga, como `SIN_FILTROS`. «Ver completados» cuenta como filtro y el botón de la hoja aparece solo con algún filtro (`DespachosViewModel.kt`, `nucleo/api/FiltrosDespachos.kt`) |
| 8 | Con el pedido completado, la logística mostraba campos deshabilitados | Se lee como texto, o no aparece si no hay nada (`cotizar/LogisticaDespacho.kt`, también en la sección Despacho de la cotización) |
| 9 | Los textos de la fila estaban copiados a mano en `despachos/Textos.kt`, sin vectores | `textoFacturacionFila`, `textoFacturada`, `lugarReceptorFila`, `textoBajoDespacho`, `textoSalida` y `textoNotaFila` salen de `src/negocio/despachos.ts`, están en `nucleo/reglas/Despachos.kt` y los cubren los vectores de paridad (`tests/vectores-movil.test.ts`) |

Siguen distintas, por decisión: la paginación continua de la app, el orden en la hoja de filtros en vez de en los encabezados, el transportista escrito a mano en el filtro, las notas de la tarjeta sin enlace (el PDF se abre desde la ficha) y «N° de seguimiento X» en la tarjeta. El CSV sigue sin botón en las dos.

La E2E de la app (`DespachosTest`) ahora también comprueba tres cosas: que la logística de un pedido completado ya no se edita, que «Limpiar filtros» apaga «Ver completados» y que «Actividad» muestra el retroceso con su motivo.

Pruebas, completas y sin filtros, sobre el cierre:

| Suite | Resultado |
|---|---|
| `npm run typecheck` | Sin errores |
| `npm run lint` | 0 errores, los 2 avisos de siempre |
| `npm test` (vitest) | 123 archivos, 1796 pruebas, todas pasan |
| E2E web (`npm run test:e2e:paralelo`) | flujos-1: 22, flujos-2: 76, aceptación: 14 y 1 omitida |
| `./gradlew :nucleo:test :app:testDebugUnitTest :app:assemblePruebaR8` | núcleo 12, app 122, 0 fallas; BUILD SUCCESSFUL |
| `sh android/scripts/e2e.sh` | 3/3 (`DespachosTest`, `GuionCincoMinutosTest`, `ParidadAppWebTest`), más el PDF de la revisión |

La E2E web necesitó tres corridas:
- Dos no llegaron a empezar porque `next dev` se detuvo para mostrar el aviso de seguridad de Next.js (§7).
- En una, `tests/reparto-fabricas.e2e.ts:93` recibió la descarga anterior («N° 64 Santiago») en vez de la de «N° 950 Panguipulli». Es una carrera entre dos descargas en un flujo que esta rama no toca, y en la corrida siguiente pasó.

## 9. Pendientes de código cerrados después

| Pendiente | Cierre |
|---|---|
| Next.js con avisos de seguridad | `next` y `eslint-config-next` 16.4.3 → 16.4.6. `npm audit` ya no lista Next. Quedan avisos solo en herramientas de desarrollo (`vite`, `vitest`, `typescript-eslint`, `minimatch`, `cross-spawn`), que no van al servidor |
| CSV de Despachos sin botón | Web: «Exportar CSV» en el encabezado. La lógica del Historial salió a `src/app/exportacion-csv.tsx` (`useExportacionCsv`, `AvisoPartesCsv`), que usan las dos pantallas; `historial.tsx` bajó de 658 a 613 líneas. App: el mismo botón con el ícono de descarga, `ApiNeltume.exportarDespachosCsv`, y `comun/ExportacionCsv.kt` compartido con el Historial |
| E2E `reparto-fabricas` inestable | Espera la descarga del PDF de Santiago en su paso y filtra la de Panguipulli por nombre (`tests/reparto-fabricas.e2e.ts`) |
| Ícono de Despachos | `Iconos.Despachos` (`package-check`) en la barra y en el vacío |

Pruebas finales, completas y sin filtros, con Next 16.4.6:

| Suite | Resultado |
|---|---|
| `npm run typecheck` | Sin errores |
| `npm run lint` | 0 errores, los 2 avisos de siempre |
| vitest | 123 archivos, 1796 pruebas, todas pasan |
| E2E web | flujos-1: 22, flujos-2: 76, aceptación: 14 y 1 omitida; a la primera, sin el aviso de Next |
| `npm run build` | Compila con Next.js 16.4.6 |
| Gradle (`:nucleo:test :app:testDebugUnitTest :app:assemblePruebaR8`) | núcleo 12, app 123, 0 fallas |
| `sh android/scripts/e2e.sh` | 3/3, más el PDF de la revisión |

## Para Alejandro

### Preguntas para Neltume (con el supuesto aplicado)
1. **¿Una fila por pedido o por nota de pedido?** Se aplicó **por pedido**: la fila muestra sus dos notas (Panguipulli y Santiago) y el avance de cada una.
2. **¿La guía de despacho es obligatoria para despachar?** Se aplicó que **no**: se puede despachar sin guía, la fila queda con «Sin guía» y la guía se anota después.
3. **¿Hay despachos parciales por fábrica** (sale primero lo de Santiago y después lo de Panguipulli)? Se aplicó que **no**: el despacho es del pedido completo.
4. **¿Hay retiros en tienda o en fábrica?** Hoy no tienen un estado propio. Se registran escribiendo un transportista como «Retira el cliente», que el sistema acepta (`tests/operacion.test.ts` lo usa). Los transportistas sugeridos por omisión son «Starken», «Transportes Paredes», «Ignacio» y «Otro» (`src/servidor/configuracion-negocio.ts:13`). Si retiran seguido, conviene agregar «Retira en tienda» y «Retira en fábrica» en Ajustes → «Vigencia y transportistas».
5. **¿Alguien más debería ver Despachos** (por ejemplo la fábrica o un transportista)? Se aplicó que la ven **solo las cuentas de la tienda**.

### Navegación de la app (confirmar)
La barra inferior admite 5 secciones y quedó **Cotizar · Historial · Despachos · Catálogo · Ajustes**. «Clientes» salió de la barra y se abre como en la web: con el botón «Clientes» de Historial y desde el cliente de la cotización, y vuelve con «Volver». Si prefieren mantener Clientes en la barra, hay que sacar otra sección.

### Publicar la app
En el repo no queda registro de la última versión publicada. El APK local es 1.0.0 (código 1). Antes de publicar, revisa `version.json` en `/app/data/app` del servidor y usa el código siguiente. Si la última es 1.0.0 (1):

```
sh android/scripts/publicar.sh 1.1.0 2 "Nueva sección Despachos: estado, guía y transporte de cada pedido. Además, la app hace lo mismo que la página: cambiar el nombre de un producto, agregar flete y modificar una cotización emitida. Clientes se abre desde Historial."
```

Esta rama ya incluye la paridad (`feat/paridad-app-web`), así que se publica **una sola versión** con las dos cosas; el comando de `PARIDAD_APP_WEB.md` queda reemplazado por este. Va sin `minimo`: la app anterior sigue funcionando con el servidor nuevo, porque los campos nuevos son opcionales y las rutas que ya usa no cambiaron. Hay que desplegar el servidor antes de publicar la app: sin el servidor nuevo, la sección Despachos de la app no carga.

### Mensaje para Paula y Paulette

> Hola Paula y Paulette 👋 Ya está la sección **Despachos** que pidieron, en el computador y en la app.
>
> Ahí aparecen todos los pedidos que ya tienen nota de pedido, cada uno en una fila con:
> • a dónde se despacha,
> • a quién se factura y si es boleta o factura,
> • el transportista, la guía y la fecha de salida,
> • y en qué va el pedido: una línea de 5 puntos (Nota de pedido, Producción, Lista para despacho, Despachada, Completada) con lo que falta, por ejemplo «Santiago terminó; falta Panguipulli» o «Sale el 09-12 por Starken».
>
> Al tocar un pedido se abre su ficha. Ahí pueden marcar la producción de cada fábrica, dejarlo listo, registrar el despacho y cerrarlo, siempre con el botón verde de arriba. También pueden anotar la fecha programada, el número de guía y el de seguimiento (eso se puede agregar incluso después de que salió). Si algo se marcó por error, está «Volver al paso anterior».
>
> Arriba hay filtros: por etapa, fábrica, transportista, fechas, y los atajos «Atrasados», «Sin guía» y «Por facturar». Los pedidos completados se ven con «Ver completados».
>
> Es solo para ustedes: nada de esto le llega al cliente ni a la fábrica. En la app, «Clientes» ahora se abre desde Historial. Cualquier cosa que quieran cambiar, me avisan.
