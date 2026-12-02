# Paridad entre la app de Android y la web

Rama `feat/paridad-app-web`, 02-12-2026. Responde al audio de la encargada de Neltume («hay varias cosas que no se pueden hacer en la aplicación pero sí en la página: editar los nombres de los productos a mano, agregar el flete o modificar una cotización ya realizada… No sé si está aplicado todo lo de la página a la aplicación») y al pedido de Alejandro: «la idea es que se pueda hacer lo mismo en las dos versiones».

## Respuesta corta

- **Antes de esta rama, no todo lo de la página estaba en la app.** De los tres casos que nombró, el flete y «Modificar» ya existían pero quedaban escondidos. Editar el nombre de un producto de catálogo no se podía: modelo y madera solo se editaban en especiales o pendientes, la descripción abría vacía y no existía «Convertir en producto especial», aunque la ayuda de la app lo describía.
- **La auditoría completa encontró 184 capacidades** en las cuatro áreas (Cotizar, Operación y documentos, Historial y Clientes, Catálogo, Ajustes y el resto). 74 ya eran iguales. El resto se cerró o se justificó con un motivo verificable; durante el cierre aparecieron más de 40 filas nuevas, también cerradas o justificadas. No queda ninguna abierta.
- **La paridad también fue en el otro sentido.** Lo que solo tenía la app y servía en la web («Ver PDF» en el historial y «Saldo completo» en pagos) pasó a la web. Lo que solo tiene sentido en un teléfono (instalar, actualizar o guardar la contraseña) quedó justificado.
- **Una E2E de Android recorre los tres casos de punta a punta** contra el servidor de pruebas y pasa: el PDF de la revisión trae el nombre editado y la línea de flete (ver «Pruebas»).

## Los tres casos de Neltume

| Caso | Antes (`2f23a5b`) | Después |
|---|---|---|
| **A. Editar a mano el nombre del producto** | La descripción abría vacía y se guardaba tal cual (`cotizar/DetalleItem.kt:80,128`). Modelo y madera solo se editaban en especiales o pendientes (`DetalleItem.kt:171`). «Convertir en producto especial» no existía; solo lo nombraba la ayuda (`ayuda/PantallaAyuda.kt:112`). «Editar detalles» estaba solo en el menú ⋮ (`cotizar/Item.kt:194`) | **Descripción:** abre con el texto visible (`descripcionEditable`, `cotizar/item/FormularioItem.kt:76`) y se guarda con `descripcionAGuardar` (`FormularioItem.kt:163`): si queda vacía o igual a la generada, se guarda `null`. Ambas reglas salen de `src/negocio/descripcion-item.ts` y la web las usa igual (`src/app/cotizacion-panel.tsx:1216,1225`). **Campos:** «Modelo» o «Nombre del producto» y «Madera» se editan en todos los ítems (`cotizar/DetalleItem.kt:139-140`). **Convertir:** «Convertir en producto especial» usa el texto de la web (`cotizar/item/BloquesDetalle.kt:52-63`) y envía exactamente el cuerpo de la web (`Cambios.convertirEnEspecial`, `nucleo/api/Acciones.kt:350`, probado contra la web en `EsquemaAccionTest`). **Acceso:** botón «Editar detalles» visible en la tarjeta (`cotizar/Item.kt:250`), que también sigue en el menú (`:213`). Cabe en 360 dp. «Corregir pedido» mantiene sus límites. |
| **B. Agregar flete** | El botón «Agregar flete» estaba dentro de la línea, al final de la lista. En una emitida no se veía nada hasta tocar «Modificar» (`cotizar/Panel.kt:168`, `Secciones.kt:452-490`). Sin mensajes de error. | **Dónde está:** «Agregar flete» en la cabecera de Productos, como el «+ Agregar flete» de la web (`cotizar/Panel.kt:266`; web `cotizacion-panel.tsx:519`). La línea de flete está en `cotizar/panel/Flete.kt:55-110` (descripción, cantidad, unitario, «Guardar flete», «Quitar flete»), con los errores exactos de la web. **En una emitida sin modificar:** aparece «Para agregar flete, toca Modificar», con el botón «Modificar» (`Flete.kt:118-119`). **Starken:** la tarifa sigue en `cotizar/Secciones.kt:363`. **Montos:** neto, IVA y total salen tal cual de `q.montos` (`cotizar/panel/Totales.kt`), como la web y el PDF. |
| **C. Modificar una emitida → revisión** | «Modificar» estaba solo dentro de un aviso de la lista, que se iba con el scroll (`Panel.kt:120-125`). En modo edición, la barra ofrecía «Emitir revisión», que llamaba a `emitir` sobre la emitida (`Panel.kt:326-331`). | **Dónde está:** «Modificar» / «Terminar» va en la barra fija, junto al total, sin hacer scroll (`cotizar/panel/BarraTotal.kt:102`). También está en el menú «Más acciones» de la cotización (`cotizar/PantallaCotizar.kt:255`) y en el aviso, con los textos de la web (`cotizar/panel/EstadoPanel.kt:90-91`; web `cotizacion-panel.tsx:586`). **Barra:** se quitó «Emitir revisión»; la acción principal es «Registrar aprobación del cliente», como en la web (`BarraTotal.kt:47,124`). **Desde el Historial:** al abrir una emitida, «Modificar» queda a un toque. **Aprobada:** «Deshacer aprobación» → «Modificar», con el mismo texto de confirmación que la web (`cotizar/Seguimiento.kt:334-338`). **Flujo:** el primer cambio crea la revisión en borrador con `origen`; al emitirla, la original queda «reemplazada» con su PDF (comprobado por la E2E). |

## Hipótesis del diagnóstico

- **H1 (versión antigua): poco probable que sea la causa.** El APK de la raíz (`Cotizador Neltume.apk`, 18-11-2026) es la versión 1.0.0, código 1 (`aapt2 dump badging`). `android/` no había cambiado desde el commit que creó la app (`5f79872`, 17-11-2026). Es decir, si los teléfonos tienen la 1.0.0, ya tenían todo lo que había en `main`. Igual hay que confirmar qué versión muestran (ver «Para Alejandro»).
- **H2 (funciones escondidas): confirmada para flete y «Modificar».** Existían, pero el flete solo aparecía al final de la lista y, en una emitida, no aparecía hasta modificar. «Modificar» estaba dentro de un aviso que se iba con el scroll.
- **H3 (brechas reales): confirmada.** Además del nombre del producto, había brechas reales:
  - **Motivos más largos que el límite del servidor.** Anular, anular un pago y volver al paso anterior aceptaban motivos de hasta 500 caracteres, contra 300 del servidor: entre 301 y 500, el servidor respondía 400.
  - **«Emitir revisión».** Llamaba a `emitir` sobre la propia emitida.
  - **Facturación sin precarga ni autocompletar.** Faltaban la precarga del receptor por RUT y el autocompletado con clientes.
  - **«Regenerar PDF» con textos falsos.** Se ofrecía aunque el PDF existiera, y su confirmación decía que el archivo ya no estaba.
  - **Ítems pendientes.** Faltaban «Cotizar como ítem libre», «todas de hoja / vano» y «Agregar como observación».
  - **Diferencias de texto en todas las pantallas.**

## Decisiones

1. **Por omisión se cerró todo:** FALTA_APP, DISTINTA, ESCONDIDA y SOLO_APP. Solo quedaron fuera las filas con un motivo verificable. Ese motivo está en la columna «Nota» de la matriz: adaptación táctil, solo del teléfono, solo de la web o código muerto.
2. **La regla del servidor manda.** No se tocó el servidor: todos los cambios de la app envían acciones que ya existían, validadas por `src/servidor/esquema-accion.ts`. Los cuerpos nuevos se validan contra ese esquema (`EsquemaAccionTest`).
3. **Toda regla que la app repite sale de `src/negocio/*` o `src/app/formato.ts` y queda cubierta por vectores** (ver «Reglas movidas al núcleo»).
4. **Filtros del historial.** Seguimiento, Operación y Vendedora pasan a selección única en la app, como en la web. El servidor acepta listas, pero una sola regla para las dos plataformas evita resultados distintos con los mismos filtros.
5. **Los textos de la app son los de la web.** Se adaptaron solo cuando el texto de la web sería falso en el teléfono, por ejemplo «junto al total» (P-N8) o «tu borrador se conservó» (K-25), o cuando la diferencia es una adaptación táctil, como confirmar antes de cerrar sesión (K-11).
6. **Archivos grandes.** Ninguno de los que ya pasaban de 500 líneas creció: se extrajo código a `cotizar/item/`, `cotizar/panel/`, `cotizar/operacion/`, `historial/FilaHistorial.kt`, `clientes/HojaCliente.kt`, `catalogo/Alta*.kt` y, en la web, `historial/fila-historial.tsx` y `pago-operacion.tsx`. Ver «Tamaño de archivos».

### Resumen por clasificación (184 filas del inventario)

| Clasificación en el inventario | Filas | Cerradas | Justificadas | Iguales (sin cambios) |
|---|---|---|---|---|
| FALTA_APP | 14 | 13 | 1 | 0 |
| DISTINTA | 75 | 68 | 7 | 0 |
| ESCONDIDA | 6 | 4 | 2 | 0 |
| SOLO_APP | 5 | 1 | 4 | 0 |
| SOLO_WEB_JUSTIFICADA | 7 | 1 | 6 | 0 |
| IGUAL | 74 | 4 | 0 | 70 |
| OTRA (área ajena) | 3 | 3 | 0 | 0 |

Filas abiertas sin justificación: **0**.

## Reglas movidas al núcleo (con vectores)

Cada regla sale de la web a `src/negocio/*` o `src/app/formato.ts`: la web la importa desde ahí, se agrega a `tests/vectores-movil.test.ts` y se porta a `android/nucleo/.../reglas/`. Los vectores se regeneraron con `ACTUALIZAR_VECTORES=1 npx vitest run tests/vectores-movil.test.ts tests/esquema-movil.test.ts`.

| Regla | Origen web (antes → ahora) | Núcleo de Android |
|---|---|---|
| `lineaDe`, `descripcionItem`, `descripcionGenerada`, `descripcionAGuardar`, `descripcionEditable` | `cotizacion-panel.tsx` → `src/negocio/descripcion-item.ts` | `reglas/DescripcionItem.kt` |
| `limpiarTermino` (búsqueda «N° 323») | `historial.tsx` → `src/app/formato.ts` | `reglas/Formato.kt` (lo usan el listado y la papelera de `ApiNeltume`) |
| `errorDescuentoItem`, `descuentoEscrito` | `descuento-item.tsx` → `src/negocio/descuento-item.ts` | `reglas/DescuentoEscrito.kt` (también `SIN_CATALOGO`) |
| `categoriaMargen`, `margenProducto`, `textoMargen` | `precios.ts`; `margenes.tsx` → `src/negocio/ganancia.ts` | `reglas/Ganancia.kt` |
| `fechaHora` (actividad y cuentas), `partesCsv`, `MAX_EXPORTACION` | `actividad.tsx`, `ajustes/cuentas.ts`, `historial.tsx` → `src/app/formato.ts` | `Fechas.fechaYHora`, `reglas/Formato.kt` |
| `errorCantidadFlete`, `errorUnitarioFlete` | `cotizacion-panel.tsx` → `src/negocio/flete.ts` | `reglas/Estado.kt` |
| `errorNumeroManual`, `errorNumeroNuevo`, `serieDe` | `dialogos-cotizacion.tsx` → `src/negocio/numeracion.ts` | `reglas/Numeracion.kt` |
| `errorDescuento`, `descuentoAutomatico` | `panel-totales.tsx` → `src/negocio/descuento-cantidad.ts` | `reglas/Precios.kt` |
| `receptorAGuardar`, `validarReceptor`, `mismosReceptores`, `combinarReceptorConRegistro`, `receptorDesdeSugerencia` | `receptor-facturacion.tsx`, `facturacion-operacion.tsx`, `clientes/*` → `src/negocio/facturacion.ts` | `reglas/Clientes.kt` |
| `Cambios.convertirEnEspecial`, `Limites.LARGO_MOTIVO = 300` | cuerpo de `cotizacion-panel.tsx`; `max(300)` de `esquema-accion.ts` | `api/Acciones.kt`, `reglas/Limites.kt`, con pruebas en `EsquemaAccionTest` |

No cambió ninguna respuesta del servidor que lea la app, así que no hizo falta regenerar el contrato (`npm run movil:contrato`).

## Errores encontrados fuera de la paridad

- **La app se cerraba al escribir rápido en el buscador del catálogo.** Al reemplazar una búsqueda en curso, OkHttp cerraba la respuesta en el hilo principal y Android cerraba la app con `NetworkOnMainThreadException`. Ya pasaba en `main` (`nucleo/api/ClienteHttp.kt`, sin cambios desde `5f79872`). Arreglado: las llamadas corren en `Dispatchers.IO`.
- **Motivos de hasta 500 caracteres frente a 300 en el servidor**, en anular, anular un pago y volver al paso anterior: el servidor respondía 400. Ahora todos usan `Limites.LARGO_MOTIVO`, y una prueba falla si el servidor cambia su límite.
- **E2E de Android inestable.** `next dev` a veces responde y se detiene segundos después para mostrar un aviso de actualización de Next. `android/scripts/e2e.sh` ahora da el servidor por listo solo si sigue vivo y precompila las rutas. El aviso recomienda actualizar Next 16.4.3 por una vulnerabilidad conocida; no se tocó en esta rama.

## Filas nuevas encontradas durante el cierre

| ID | Pantalla | Capacidad | Resolución |
|---|---|---|---|
| C-N1 | Tarjeta del ítem | Título y subtítulo como la web (`s.modelo` en especiales; «Producto especial · fuera de catálogo · madera», «Otro cargo · no va a fábrica», código o «Pendiente de completar») | CERRADA (`cotizar/Item.kt`, `cotizar/item/ReglasItem.kt`) |
| C-N2 | Detalle | Rótulo «Observación del producto» | CERRADA |
| C-N3 | Detalle | «Datos del producto» y «Costo de fábrica · Precio al cliente» | CERRADA |
| C-N4 | Detalle | Un descuento vacío no quita el descuento, como la web | CERRADA |
| C-N5 | Agregar producto | Hoja o vano empieza «por confirmar», no «Hoja» | CERRADA |
| C-N6 | Producto especial | Referencias del cliente al crearlo | CERRADA (`cotizar/Referencias.kt`, `ListaReferencias`) |
| C-N7 | Detalle | «Ganancia estándar: X · Ganancia aplicada: Y» | CERRADA (`reglas/Ganancia.kt`) |
| C-N8 | Tarjeta pendiente | «Completar producto» | CERRADA |
| C-N9 | Agregar producto | Conteo, agrupado y «Reintentar» de la búsqueda | CERRADA |
| C-N10 | Tarjeta | Bloque «Falta confirmar la medida» con «Medida de hoja» / «Medida de vano» | CERRADA (`cotizar/item/MedidaTarjeta.kt`) |
| C-N11 | Producto especial | Opción «Otro cargo (ítem libre…)» | JUSTIFICADA: no cabe en un chip; el texto va debajo |
| C-N12 | Referencias | Confirmar «Eliminar referencia» | CERRADA |
| P-N1 | Diálogo de emitir | Botón «Emitir y generar PDF» | CERRADA |
| P-N2 | Precios cambiaron | Orden mensaje → avisos → nuevo total | CERRADA |
| P-N3 | Diálogo de emitir | «Hay N datos escritos sin guardar…» (panel e ítems) | CERRADA |
| P-N4 | Barra de una aprobada | «Ver seguimiento del pedido» | CERRADA |
| P-N5 / P-N8 | Aviso «PDF listo» | Texto | JUSTIFICADA: en la app el PDF está en «Documentos», no «junto al total» |
| P-N6 | Barra de un borrador | «X de N ítems con precio» y el conteo de pendientes | CERRADA |
| P-N7 | Detalle de un pendiente | Sus preguntas, con «Crear en el catálogo» | CERRADA |
| O-N1 | Facturación | El borrador se reinicia solo si cambia lo guardado | CERRADA |
| O-N2 | Pagos | Rótulo «Fecha del pago» | CERRADA |
| O-N3 | Notas internas | «fecha · usuario: texto» en una línea | CERRADA |
| K-N1 | Cotizar | Duplicar una línea abre la copia | CERRADA (`Efecto.AbrirItem`) |
| K-N2 a K-N8 | Ajustes y Catálogo | Textos de Asistente, barra de guardar, Usuarios, Precios y Cotizaciones, Starken, títulos, Gestionar, Modelos, Alta, Alias | CERRADAS |
| K-N9 | Catálogo · Modelos (web) | La web rechazaba «−» en el ajuste que su propia ayuda muestra | CERRADA en la web (`src/app/modelos-catalogo.tsx:164`) |
| K-N10 | Logo en el teléfono | El logo configurado se ve en el pie de Ajustes | CERRADA |
| K-N11 | Ajustes y Catálogo (segunda vuelta) | Placeholders de la web, Usuarios (nombre, 409, error con «Reintentar», títulos), «Tramo N», barra de guardar visible y deshabilitada, vacíos, prefijo «$», «Elige el tipo de producto», alta prellenada desde una pregunta pendiente, «Fila N», quitar el último alias, «Avanzado · …» | CERRADAS. Justificada solo la validación del correo de la empresa: la web no tiene texto propio, valida el navegador. |
| — | Diálogos | La «ceja» de los diálogos de la web («CONFIRMAR», «CLAVE API») | JUSTIFICADA: rótulo decorativo; rediseño visual fuera de alcance |

## Matriz completa

Leyenda de rutas: `W/` = `src/app/`; `A/` o sin prefijo en la app = `android/app/src/main/kotlin/cl/puertasneltume/cotizador/`; `P/` = `A/cotizar/panel/`; `op/` = `A/cotizar/operacion/`; `S` / `Seg` = `A/cotizar/Seguimiento.kt`; `Sec` = `A/cotizar/Secciones.kt`; `Dlg` = `A/cotizar/Dialogos.kt`; `PC` = `A/cotizar/PantallaCotizar.kt`; `VM` = `A/cotizar/CotizadorViewModel.kt`; `Doc` = `A/documentos/PantallaDocumento.kt`; `N/` = `android/nucleo/src/main/kotlin/cl/puertasneltume/cotizador/nucleo/reglas/`; `seg`, `fact`, `rec`, `dlg`, `cot`, `panel`, `tot` = `W/seguimiento-operacion.tsx`, `W/facturacion-operacion.tsx`, `W/receptor-facturacion.tsx`, `W/dialogos-cotizacion.tsx`, `W/cotizador.tsx`, `W/cotizacion-panel.tsx`, `W/panel-totales.tsx`. Las columnas «Web» y «App» son las del inventario, sobre `2f23a5b` (antes de esta rama); «Después» es la ubicación al cerrar la fila.

| ID | Pantalla · estado | Capacidad | Web (antes) | App (antes) | Acción / endpoint | Clasificación del inventario | Resolución | Después | Nota |
|---|---|---|---|---|---|---|---|---|---|
| C-01 | Cotizar · emitida | Entrar a modificar una emitida (crea revisión) | src/app/cotizacion-panel.tsx:423,594 | app/cotizar/Panel.kt:120-125 | editar / quitar / … (el servidor crea la revisión) | DISTINTA | CERRADA | A/cotizar/Panel.kt:136-140; P/EstadoPanel.kt:66-68 | Textos exactos de la web. Se muestra si `EMITIDA && esEditable(q)` (H-35). |
| C-02 | Cotizar · emitida | Encontrar «Modificar» | cotizacion-panel.tsx:594 (aviso fijo bajo el título) | Panel.kt:120 (un ítem de la lista, BotonTexto dentro de un Aviso) | — | ESCONDIDA | CERRADA | P/EstadoPanel.kt:21 (estado por id, se conserva al rotar); P/BarraTotal.kt:79-87 («Modificar»/«Terminar» junto al total); A/cotizar/PantallaCotizar.kt:248-256 … | Captura `panel-emitida-360`: todo cabe en 360 dp. |
| C-03 | Cotizar · emitida modificando | Acción principal de la barra | cotizacion-panel.tsx:1750 («Registrar aprobación del cliente», sigue igual en modo edició… | Panel.kt:326-331 («Emitir revisión» → `vm.emitir` sobre la emitida) | emitir | DISTINTA (SOLO_APP) | CERRADA | P/BarraTotal.kt (rama eliminada) | Una prueba confirma que el texto ya no aparece. |
| C-04 | Cotizar · borrador / emitida modificando | Agregar flete (botón) | cotizacion-panel.tsx:527 («+ Agregar flete», en la cabecera de Productos y en el menú «Ed… | Secciones.kt:459, que Panel.kt:168 pone después de todos los ítems | editar.fleteLinea | ESCONDIDA | CERRADA | Panel.kt:147 y 254-257 («Agregar flete» en la cabecera); P/Flete.kt:120-124 y Panel.kt:184-185 (indicación con «Modificar») | Igual que la web: solo con productos y sin flete. |
| C-05 | Cotizar · borrador / modificando | Mostrar la línea de flete | cotizacion-panel.tsx:1454 (si flete>0 o hay descripción) | Panel.kt:168 (`q.flete > 0 \ | \ | editable`), Secciones.kt:458 | CERRADA | P/Flete.kt:46-110; Panel.kt:183 | Se muestra con `flete>0`, con descripción o recién pedida. Errores exactos de la web; $0 y vacío son válidos. «Quitar flete» funciona también con solo descripción. Al agregarla, el foco va al unitari… |
| C-06 | Cotizar · borrador / modificando | Editar descripción, cantidad y unitario del flete | cotizacion-panel.tsx:164-245 (cada campo se guarda solo) | Secciones.kt:471-485 (un solo «Guardar flete») | editar.fleteLinea{descripcion,cantidad,unitario} | DISTINTA | CERRADA | P/Flete.kt:46-110; Panel.kt:183 | Se muestra con `flete>0`, con descripción o recién pedida. Errores exactos de la web; $0 y vacío son válidos. «Quitar flete» funciona también con solo descripción. Al agregarla, el foco va al unitari… |
| C-07 | Cotizar · borrador / modificando | Quitar el flete | cotizacion-panel.tsx:256 | Secciones.kt:469 (solo si flete>0) | editar.fleteLinea=null | DISTINTA | CERRADA | P/Flete.kt:46-110; Panel.kt:183 | Se muestra con `flete>0`, con descripción o recién pedida. Errores exactos de la web; $0 y vacío son válidos. «Quitar flete» funciona también con solo descripción. Al agregarla, el foco va al unitari… |
| C-08 | Cotizar · borrador / modificando | Editar «Descripción para el documento» | cotizacion-panel.tsx:1222-1235 (abre con el texto visible; guarda con `descripcionAGuarda… | DetalleItem.kt:80,128,189 (abre vacía; manda el texto tal cual) | editar.items[].descripcion | DISTINTA | CERRADA | DetalleItem.kt:132, item/FormularioItem.kt:62 (`descripcionEditable`) y :155-158 (`descripcionAGuardar`) | Rige también en «Corregir pedido». Rótulo exacto, máximo 300. Solo se envía si el texto cambió. |
| C-09 | Cotizar · corregir pedido (aprobada con nota) | Editar la descripción | cotizacion-panel.tsx:1226 (`editableDato`) | DetalleItem.kt:189 | editar_pedido.descripcion | DISTINTA | CERRADA | DetalleItem.kt:132, item/FormularioItem.kt:62 (`descripcionEditable`) y :155-158 (`descripcionAGuardar`) | Rige también en «Corregir pedido». Rótulo exacto, máximo 300. Solo se envía si el texto cambió. |
| C-10 | Cotizar · borrador / modificando | Editar «Modelo» de un ítem de catálogo | cotizacion-panel.tsx:1240 (todos los ítems) | DetalleItem.kt:171 (solo especial o pendiente) | editar.items[].modelo | FALTA_APP | CERRADA | DetalleItem.kt:133-134; FormularioItem.kt:161-166 | El rótulo dice «Nombre del producto» en especiales y «Modelo» en los demás. Los libres no tienen «Madera». Se guarda `v.trim() ‖ null`. En «Corregir pedido» los campos se ven deshabilitados. |
| C-11 | Cotizar · borrador / modificando | Editar «Madera» de un ítem de catálogo | cotizacion-panel.tsx:1259 | DetalleItem.kt:173 (solo especial o pendiente) | editar.items[].madera | FALTA_APP | CERRADA | DetalleItem.kt:133-134; FormularioItem.kt:161-166 | El rótulo dice «Nombre del producto» en especiales y «Modelo» en los demás. Los libres no tienen «Madera». Se guarda `v.trim() ‖ null`. En «Corregir pedido» los campos se ven deshabilitados. |
| C-12 | Cotizar · borrador / modificando | Convertir un ítem de catálogo en producto especial | cotizacion-panel.tsx:~1180-1215 (botón en 1215) | — (la ayuda lo describe: ayuda/PantallaAyuda.kt:112) | editar.items[].{personalizado:{familia}, precioUnitario, costoFabrica} | FALTA_APP | CERRADA | DetalleItem.kt:131; item/BloquesDetalle.kt:57-75 | Texto exacto de la web, «Convirtiendo…» mientras guarda, `vm.editar("item.$i.convertir") { convertirEnEspecial(i, linea) }`. |
| C-13 | Cotizar · pendiente | Cotizar como especial un pendiente | cotizacion-panel.tsx:~827-851 (pide el precio en el mismo campo) | DetalleItem.kt:209-216 (sin precio) | editar.personalizado (+precioUnitario) | DISTINTA | CERRADA | ReglasItem.kt:40-65; BloquesDetalle.kt:101-118 | Envía `familiaEspecial` y el precio si está escrito. Aparece solo si es editable, tiene modelo y el rechazo está en SIN_CATALOGO. Agrega la ayuda de `medida_no_disponible`. |
| C-14 | Cotizar · pendiente modelo_desconocido | Cotizar como ítem libre | cotizacion-panel.tsx:861 | — (solo el chip «Ítem libre» de FAMILIAS_ESPECIAL, que aparece después de pasar a especia… | editar.personalizado{familia:'OTRO'}+precio | ESCONDIDA | CERRADA | ReglasItem.kt:46; BloquesDetalle.kt:114 | «Cotizar como ítem libre» solo con `modelo_desconocido`. Exige precio y usa el mensaje de la web. |
| C-15 | Cotizar · borrador | Elegir hoja o vano | cotizacion-panel.tsx:901 | Item.kt:210, DetalleItem.kt:186 | editar.items[].tipoMedida | IGUAL | IGUAL | sin cambios |  |
| C-16 | Cotizar · borrador | Elegir hoja o vano para todas las puertas | cotizacion-panel.tsx:912 («todas de hoja / todas de vano») | — | editar.items[] (varios) | FALTA_APP | CERRADA | Item.kt:228; item/MedidaTarjeta.kt:69-187 | «Las N puertas pendientes: todas de hoja · todas de vano», en la primera puerta, con `indicesMedidaSinTipo`. |
| C-17 | Cotizar · borrador | «Agregar como observación» (rectificar medida) | cotizacion-panel.tsx:1169 | — | editar.items[].observaciones | FALTA_APP | CERRADA | DetalleItem.kt:122; BloquesDetalle.kt:79-95; ReglasItem.kt:71-84 | `RECTIFICAR_MEDIDA` y «Agregar como observación»; guarda en el momento. |
| C-18 | Cotizar · borrador / modificando | Cambiar la cantidad | cotizacion-panel.tsx:932 | Item.kt:264-271 (stepper), DetalleItem.kt:170 | editar.cantidades | IGUAL | CERRADA | FormularioItem.kt:29-35 | Textos exactos de la web, con tope de $100.000.000. Nombre y madera de un especial usan los mensajes del servidor (`edicion.ts`). |
| C-19 | Cotizar · borrador / modificando | Fijar el precio unitario | cotizacion-panel.tsx:956 | DetalleItem.kt:194 | editar.items[].precioUnitario | DISTINTA | CERRADA | FormularioItem.kt:29-35 | Textos exactos de la web, con tope de $100.000.000. Nombre y madera de un especial usan los mensajes del servidor (`edicion.ts`). |
| C-20 | Cotizar · borrador / modificando | Costo de fábrica de un especial | cotizacion-panel.tsx:1402 | DetalleItem.kt:195 | editar.items[].costoFabrica | DISTINTA | CERRADA | FormularioItem.kt:29-35 | Textos exactos de la web, con tope de $100.000.000. Nombre y madera de un especial usan los mensajes del servidor (`edicion.ts`). |
| C-21 | Cotizar · borrador / modificando | Ganancia de la línea | cotizacion-panel.tsx:1427 (MargenLinea en margenes.tsx, con el botón «Usar la ganancia de… | DetalleItem.kt:196 (se vacía el campo) | editar.items[].margen | DISTINTA | CERRADA | DetalleItem.kt:157-158; BloquesDetalle.kt:123-131 | Botón «Usar la ganancia de la cotización / estándar». El campo se llama «Ganancia de la línea (%)» y abre con la ganancia aplicada. |
| C-22 | Cotizar · borrador / modificando | Descuento especial del ítem | cotizacion-panel.tsx:1436 (DescuentoLinea) | DetalleItem.kt:197-203 | editar.items[].descuento | IGUAL | CERRADA | BloquesDetalle.kt:137-163; ReglasItem.kt:88-130 | Errores, «Porcentaje (%)» / «Monto por unidad ($)», «Quitar descuento» y el resumen de la web. Antes, vaciar el campo quitaba el descuento; ahora vacío no cambia nada, como la web. |
| C-23 | Cotizar · borrador / modificando | Ganancia de la cotización | margenes.tsx:161-179 | Secciones.kt:423-447 | editar.margenCotizacion | IGUAL | IGUAL | sin cambios |  |
| C-24 | Cotizar · borrador / modificando | Descuento general y «Restaurar automático» | panel-totales.tsx:49,105 | Secciones.kt:529-548 | editar.descuento / descuentoAutomatico | IGUAL | IGUAL | sin cambios |  |
| C-25 | Cotizar · borrador / modificando | Observaciones de la cotización | cotizacion-panel.tsx (CampoEditable «Observaciones», ~1494) | Secciones.kt:406-419 | editar.observaciones | IGUAL | IGUAL | sin cambios |  |
| C-26 | Cotizar · borrador / modificando | Datos del cliente | clientes/bloque-cliente-cotizacion.tsx:148 | Secciones.kt:169 | editar.cliente | IGUAL | IGUAL | sin cambios |  |
| C-27 | Cotizar · borrador / modificando | Referencias del ítem | referencias-item.tsx | Referencias.kt:124,168 | editar.items[].referencias | IGUAL | IGUAL | sin cambios |  |
| C-28 | Cotizar · borrador / modificando | Quitar un ítem | cotizacion-panel.tsx:1100; confirmación cotizador.tsx:1189 | Item.kt:200 (y el gesto de deslizar, Item.kt:148); CotizadorViewModel.kt:628-631 | quitar | DISTINTA | CERRADA | Item.kt:125, 142, 148, 216; item/BloquesDetalle.kt:164; ReglasItem.kt:148-153 | Menú, deslizar y TalkBack piden confirmación: título y botón «Quitar ítem», «¿Quitar «…» de la cotización?» y, si está emitida, la segunda frase. Usé `DialogoConfirmacion`. |
| C-29 | Cotizar · borrador / modificando | Duplicar una línea | cotizacion-panel.tsx:1087 | Item.kt:197 | duplicar_item | IGUAL | IGUAL | sin cambios |  |
| C-30 | Cotizar · borrador / modificando | Mover arriba o abajo y arrastrar | cotizacion-panel.tsx:1056,1066 | Item.kt:198-199, Panel.kt:155 | reordenar | IGUAL | IGUAL | sin cambios |  |
| C-31 | Cotizar · borrador / modificando | Deshacer y rehacer | cotizacion-panel.tsx:~503 | Panel.kt:235-236; CotizadorViewModel.kt:644-674 | restaurar_items (+ editar) | IGUAL | IGUAL | sin cambios |  |
| C-32 | Cotizar · todos | Ocultar o mostrar costos | cotizacion-panel.tsx:493 | Panel.kt:238 | — (local) | IGUAL | IGUAL | sin cambios |  |
| C-33 | Cotizar · borrador / modificando | Agregar un producto del catálogo | cotizacion-panel.tsx («+ Agregar producto» / «+ Producto») | Panel.kt:239; AgregarProducto.kt:307-308 | agregar_producto | IGUAL | IGUAL | sin cambios |  |
| C-34 | Cotizar · borrador / modificando | Crear un producto especial | alta-producto.tsx | AgregarProducto.kt:212,384 | agregar_personalizado | IGUAL | CERRADA | AgregarProducto.kt (2b78d75) | Rótulos, ayudas y errores de la búsqueda y del especial; «Reintentar»; hoja o vano empieza «Por confirmar». `W/alta-producto.tsx` corresponde a `AltaProducto.kt`, que no es mío: no lo comparé. |
| C-35 | Cotizar · borrador | Emitir y generar PDF (incluye precios_cambiaron) | cotizacion-panel.tsx:1738; cotizador.tsx:~1110-1160 | Panel.kt:309-317; CotizadorViewModel.kt:727-756 | emitir | IGUAL | IGUAL | sin cambios |  |
| C-36 | Cotizar · borrador | «Resolver medida» | cotizacion-panel.tsx:~1727 | Panel.kt:312 | — | IGUAL | IGUAL | sin cambios |  |
| C-37 | Cotizar · emitida | Registrar la aprobación | cotizacion-panel.tsx:1750 («Registrar aprobación del cliente») | Panel.kt:319-325 («Registrar aprobación») | aprobar | DISTINTA | CERRADA | P/BarraTotal.kt:103-110 | Mismo texto con y sin «Modificar». Se agregó la ayuda «La vigencia terminó: se pedirá confirmar antes de aprobar.» |
| C-38 | Cotizar · todos | Duplicar la cotización | cotizacion-panel.tsx:~1773 (menú) | PantallaCotizar.kt:240 | duplicar | IGUAL | IGUAL | sin cambios |  |
| C-39 | Cotizar · todos | Copiar el resumen | cotizacion-panel.tsx:1779 (solo con ítems valorizados) | PantallaCotizar.kt:241 (siempre) | — | DISTINTA | CERRADA | PantallaCotizar.kt:258 | Solo si `montos.lineas.isNotEmpty()`. |
| C-40 | Cotizar · borrador sin número | Eliminar el borrador | cotizacion-panel.tsx:1786; cotizador.tsx:1207 | PantallaCotizar.kt:242-243; CotizadorViewModel.kt:809-819 | eliminar | IGUAL | IGUAL | sin cambios |  |
| C-41 | Cotizar · emitida / aprobada | Anular | cotizacion-panel.tsx:1792 | PantallaCotizar.kt:244-252 | anular | DISTINTA | CERRADA | PantallaCotizar.kt:261 | Solo en emitida o aprobada (con el motivo si no se puede anular). |
| C-42 | Cotizar · chat | Enviar el pedido por chat (crear o editar) | cotizador.tsx:1494-1548 | CotizadorViewModel.kt:405-458 | chat | IGUAL | IGUAL | sin cambios |  |
| C-43 | Cotizar · chat | «Modifica la 323»: elegir entre varias cotizaciones | cotizador.tsx:1529,1875 | CotizadorViewModel.kt:441-446,494-527; Chat.kt:472 | chat (objetivoId/objetivoActualizada) | IGUAL | IGUAL | sin cambios |  |
| C-44 | Cotizar · chat | «Ninguna de estas» | cotizador.tsx:1919 | Chat.kt:472 | — | IGUAL | IGUAL | sin cambios |  |
| C-45 | Cotizar · chat sin edición | «Duplicar como cotización nueva» | cotizador.tsx:1982 | Chat.kt:166 | duplicar | IGUAL | IGUAL | sin cambios |  |
| C-46 | Cotizar · aprobada / emitida | Comentario y estado comercial | seguimiento-operacion.tsx:135,450-452 (no es de mi área) | Seguimiento.kt:371-379,698 | comentario / comercial | IGUAL | IGUAL | sin cambios |  |
| C-47 | Cotizar · corregir pedido | Corregir un ítem tras generar la nota | cotizacion-panel.tsx:~1113 | DetalleItem.kt:165-168; CotizadorViewModel.kt:612-623 | editar_pedido | IGUAL | IGUAL | sin cambios |  |
| O-01 | Seguimiento · emitida, aprobada | Ver la línea de pasos y «Paso X de N» | `seg:327-339`, linea-pasos.tsx:7-37 | `Seg:270-277` | — | DISTINTA (la web pone un detalle bajo cada paso: fechas, «50 %», «N° 577 y 59», «1 de 2 fábricas», transportista, «Registrada», y lo agrega al resumen «Paso X de N: Y, detalle»; la app no) | CERRADA | S:248 → op/Pasos.kt:34 (`detallesPasos`), :56 (`resumenPasos`), :84 (`RotulosPasos`) | No toqué `diseno/`. En teléfono va la línea más «Paso X de N: Y, detalle»; desde 600 dp de ancho, el nombre y el detalle bajo cada punto, como la web en el teléfono y en el escritorio. |
| O-02 | Seguimiento · aprobada | Ver el pago recibido (barra y %) | `seg:340-349` | `Seg:278-287` | — | IGUAL | IGUAL | sin cambios |  |
| O-03 | Seguimiento · aprobada sin notas, pagado < anticipo | Ir a pagos desde «Registrar anticipo» | `seg:252-253` | `Seg:211-212` | — | IGUAL | IGUAL | sin cambios |  |
| O-04 | Seguimiento · aprobada sin notas, con anticipo | Generar las notas de pedido (abrir el reparto con generar) | `seg:166-170`, `seg:254-261` | `Seg:213-218`, `Seg:600` | `generar_nota` (+`asignaciones` opcional) | IGUAL (el cuerpo es el mismo: asignaciones solo si cambian) | IGUAL | sin cambios |  |
| O-05 | Diálogo de reparto · generar | Confirmar la generación (botón y resumen) | `dlg:902-907`, `dlg:917-919` | `Seg:592` | `generar_nota` | DISTINTA (la web dice «Generar nota de pedido»/«Generar notas de pedido» y un resumen en vivo: «Se generarán N notas: Panguipulli, 3 ítems · …» o «Ningún ítem tiene fábrica todavía.»; la app solo dice «Generar» y no mue… | CERRADA | op/Dialogos.kt:163 (`resumenReparto`), :221 | El resumen en vivo dice «Se generarán N notas: …», «Se generará 1 nota: …» o «Ningún ítem tiene fábrica todavía.», con «· sin fábrica: N ítems». El botón dice «Generar nota de pedido» o «Generar nota… |
| O-06 | Seguimiento · emitida o aprobada sin notas | Repartir los ítems entre fábricas | `seg:413-431`, `seg:171-175` | `Seg:333-344`, `Seg:601` | `asignar_fabricas` | IGUAL (mismo texto y mismo «Todo a …»; la app agrega el aviso «Fábricas asignadas.») | IGUAL | sin cambios |  |
| O-07 | Diálogo de reparto | Ver la ayuda de qué produce cada fábrica | `dlg:887` (`title={productosFabrica[f]}`) | — | — | SOLO_WEB_JUSTIFICADA (es un tooltip de mouse; no hay hover en táctil) | CERRADA | op/Dialogos.kt:212 | `productosFabrica` va escrito bajo cada chip. Cabe en 360 dp (captura de reparto). En ese ancho los botones de la hoja ahora van uno sobre otro: antes se cortaban en «Generar nota d…» y «Todo a Pangu… |
| O-08 | Seguimiento · pedido_generado / en_produccion | Iniciar la producción (por nota si hay varias) | `seg:177-194`, `seg:401-405` | `Seg:162-175`, `Seg:329` | `operacion` paso `iniciar_produccion` (+`fabrica` si hay varias) | IGUAL (mismos textos; la `fabrica` se manda solo con varias notas) | IGUAL | sin cambios |  |
| O-09 | Seguimiento · en_produccion | Marcar la producción terminada | `seg:195-212` | `Seg:176-191` | `operacion` `produccion_terminada` | IGUAL | IGUAL | sin cambios |  |
| O-10 | Seguimiento · saldo_pendiente / pagada sin pago total | Ir a pagos desde «Registrar saldo» | `seg:283-288` | `Seg:238-241` | — | IGUAL | IGUAL | sin cambios |  |
| O-11 | Seguimiento · pagada | Marcar lista para despacho | `seg:287` | `Seg:239-240` | `operacion` `lista_despacho` | IGUAL | IGUAL | sin cambios |  |
| O-12 | Seguimiento · lista_despacho sin transportista | Ir a Despacho desde «Indicar transportista» | `seg:290-291` (botón «Completar despacho» que abre y enfoca `#despacho-details`) | `Seg:242-243` (sin botón) | — | FALTA_APP | CERRADA | S:221 | Botón «Completar despacho» que llama a `irADespacho`. Si es null, el botón no aparece. |
| O-13 | Seguimiento · lista_despacho con transportista | Registrar el despacho | `seg:292` | `Seg:244-245` | `operacion` `despachada` | IGUAL (ninguna de las dos manda `despacho` opcional en el paso) | IGUAL | sin cambios |  |
| O-14 | Seguimiento · despachada | Completar la operación | `seg:293-294` | `Seg:247-248` | `operacion` `completada` | IGUAL | IGUAL | sin cambios |  |
| O-15 | Seguimiento · completada sin factura | Ir a facturación | `seg:298` (botón «Ir a facturación» que enfoca `#facturacion-identificador`) | `Seg:252` (sin botón) | — | FALTA_APP | CERRADA | S:230, op/Facturacion.kt:249 | «Ir a facturación» desplaza la pantalla hasta «N° o identificador externo» y le da el foco. |
| O-16 | Seguimiento · otros estados (rama por omisión) | Ir a pagos desde «Revisar el siguiente paso» | `seg:299-300` | `Seg:253` (sin botón) | — | DISTINTA (la web ofrece «Ir a pagos»; la app no ofrece botón) | CERRADA | S:231 | La rama por omisión muestra «Ir a pagos». |
| O-17 | Seguimiento · cualquier operativo con retroceso posible | Volver al paso anterior (abrir el diálogo) | `seg:360-369`, `seg:217-221` | `Seg:298`, `Seg:389-392` | `retroceder_operacion` | IGUAL (el botón aparece en las mismas condiciones) | IGUAL | sin cambios |  |
| O-18 | Diálogo de retroceso | Confirmar con un motivo obligatorio | `dlg:699-773` (título «Volver al paso anterior»; «La operación vuelve de «X» a «Y». El ca… | `Seg:540-549` y `Seg:519-538` | `retroceder_operacion` (`motivo` máx. 300) | DISTINTA (título con «¿…?»; el texto dice «pasa de» y «El motivo queda en la actividad.»; el botón es de peligro; vacío = botón deshabilitado sin mensaje; **`largoMaximo = 500` cuando el esquema permite 300**: con 301 a… | CERRADA | op/Dialogos.kt:119-127, 86, 110 | Textos de la web, ejemplo «Ej. se marcó por error», botón no peligroso, error si el motivo va vacío y `Limites.LARGO_MOTIVO`. |
| O-19 | Seguimiento · aprobada sin notas, pagos ni factura | Deshacer la aprobación | `seg:223-231`, `seg:440-447` | `Seg:356-366` | `desaprobar` | IGUAL (mismas condiciones, mismo título, mensaje y botón «Deshacer aprobación»; la web agrega el eyebrow «OPERACIÓN») | IGUAL | sin cambios |  |
| O-20 | Detalle · emitida tras desaprobar | Modificar después de deshacer la aprobación | (otro agente; aviso «Modificar» del panel) | Panel.kt:120-126 | `editar` → revisión | IGUAL (el camino es «Deshacer aprobación» → «Modificar» y el mensaje promete «podrás modificarla» en las dos) | IGUAL | sin cambios |  |
| O-21 | Seguimiento · emitida | Marcar en seguimiento | `seg:450` | `Seg:370-372` | `comercial` `seguimiento` | IGUAL | IGUAL | sin cambios |  |
| O-22 | Seguimiento · emitida | Marcar rechazada (anula) | `seg:452` | `Seg:373-380` | `comercial` `rechazada` | IGUAL (mismo texto; la app marca el botón como peligro) | IGUAL | sin cambios |  |
| O-23 | Seguimiento · todos | Ver la píldora de estado comercial, operativo, facturación y documento | `seg:432-439` | `Seg:348-355` | — | DISTINTA (la web rotula «Facturación: X» y «Documento: X»; la app muestra el valor sin rótulo) | CERRADA | S:327-330 | Píldoras «Facturación: X» y «Documento: X». |
| O-24 | Pagos · aprobada con saldo > 0 | Registrar un pago (monto, fecha, observación) | `seg:120-131`, `seg:462-471` | `Seg:434-464` | `pago` (`fecha` y `observacion` opcionales) | IGUAL en validación y textos de error. Diferencias menores: la web pone el rótulo «Fecha del pago» y la app un botón «Fecha: dd-mm-aaaa»; solo la app tiene «Saldo completo» (SOLO_APP leve) | CERRADA | `src/app/pago-operacion.tsx:44-66` (botón en :48-58); `src/app/seguimiento-operacion.tsx:447` | «Saldo completo» es un botón `type="button"` en la línea de la etiqueta del monto. Llena el monto con el saldo en formato es-CL (`1.234.567`, el mismo que deja `onBlur`) y borra el aviso de error. Se… |
| O-25 | Pagos · pagado total | Ver «Pagado en su totalidad» | `seg:457-461` | `Seg:433` | — | IGUAL | IGUAL | sin cambios |  |
| O-26 | Pagos · estados donde `pagoAnulable` | Anular un pago (botón) | `seg:479-489` | `Seg:471` | `anular_pago` | IGUAL (misma regla `pagoAnulable`; el cuerpo trae `motivo` solo si no está vacío) | IGUAL | sin cambios |  |
| O-27 | Diálogo de anulación de pago | Confirmar la anulación con motivo opcional | `dlg:616-676` (título «Anular el pago»; «Se quitará el pago de X del F y ese monto volver… | `Seg:475-490` + `Seg:519-538` | `anular_pago` (`motivo` máx. 300) | DISTINTA (título «¿Anular el pago de X?»; mensaje «Del F. Queda en la actividad con el motivo.»; **`largoMaximo = 500` con un esquema de 300**: 400 del servidor). El aviso de la producción frenada es idéntico | CERRADA | op/Dialogos.kt:145-157, op/Pagos.kt:106 | Título «Anular el pago», mensaje de la web, «Ej. monto mal ingresado», largo 300, y el aviso cuando la anulación frena la producción. Agregué al botón «Anular» la etiqueta accesible de la web. |
| O-28 | Menú · anulable (otro agente; lo cubro por el largo) | Anular la cotización | `dlg:506-593`, `cot:1225-1242` | `Dlg:280-308`, `VM:829-840` | `anular` (`motivo` máx. 300) | DISTINTA (**`Dlg:299` `largoMaximo = 500` con un esquema de 300** → 400; los textos y el botón «Anular» frente a «Anular cotización» también difieren; casilla «Entiendo que no se puede deshacer» sin «la anulación … .») | CERRADA | Dialogos.kt:335-365 | Usa `Limites.LARGO_MOTIVO` y los textos de `FormAnulacion`. |
| O-29 | Facturación · aprobada pendiente | Elegir el documento pedido (Aún no sabe/Boleta/Factura) y guardar | `fact:181-196`, `fact:223-299` | `Seg:638-657` | `datos_facturacion` (la web manda `receptor:null` si no es factura y la app lo … | DISTINTA (la web cuenta como cambio sin guardar pasar a boleta o «Aún no sabe» con un receptor guardado, y lo borra; la app no habilita «Guardar» en ese caso, `Seg:637`; la web muestra «Cambios sin guardar») | CERRADA | op/Facturacion.kt:82, 229-232 | Calcula «hay cambios» con la fórmula de la web, comparando el borrador limpio: con un receptor guardado, pasar a Boleta o «Aún no sabe» habilita Guardar. Muestra «Cambios sin guardar» y el botón secu… |
| O-30 | Facturación · pendiente, sin documento guardado | Precargar el documento habitual y el receptor desde el registro del cliente por RUT | `fact:85-110` | — (solo existe al aprobar, `Dlg:194`) | GET registro de clientes por RUT | FALTA_APP | CERRADA | op/Facturacion.kt:174-182, op/Receptor.kt:77 | Usa `api.clientePorRut`, la misma búsqueda del diálogo de aprobación, y `combinarReceptorConRegistro` igual que la web. Respeta lo que la persona ya tocó. |
| O-31 | Facturación · receptor | Llenar los campos del receptor (con sugerencias de clientes) | `rec:64-186`, clientes/autocompletar-receptor.tsx | `Dlg:269-277` | — | DISTINTA (la web autocompleta razón social y RUT desde clientes, formatea el RUT al salir y muestra «*», «Comuna (opcional)», «Correo para factura (opcional)» y la nota «Comuna y correo son opcionales. La factura se emi… | CERRADA | op/Receptor.kt:107 (`CamposReceptorFacturacion`), :139 | Sugerencias de clientes frecuentes registrados (`api.sugerirClientes`, espera de 180 ms, mínimo 2 caracteres); elegir una llena todo el receptor. Los rótulos son los de la web. Falta que SI-2 lo ench… |
| O-32 | Facturación · validación del receptor | Mostrar el error de RUT o de correo | `rec:44-51` | `Seg:652-653` | — | DISTINTA (web «Revisa el RUT (ej. 76.543.210-3).» / «Revisa el correo (ej. facturas@empresa.cl).»; app «El RUT no es válido. Revísalo.» / «El correo no es válido.») | CERRADA | op/Receptor.kt:69-70 |  |
| O-33 | Facturación · faltan datos | Ver el aviso «Faltan datos para facturar» y «Completar datos» | `fact:256-278` | `Seg:646-648` | — | DISTINTA (la app no tiene el botón «Completar datos», que pasa a Factura, ni la variante «: guarda los datos del receptor para poder emitir factura.» cuando la lista está vacía pero hay cambios) | CERRADA | op/Facturacion.kt:205-215 | «Completar datos» y la variante «: guarda los datos del receptor para poder emitir factura.». |
| O-34 | Facturación · pendiente | Copiar los datos para facturar | `fact:290-297` | `Seg:658-660` | — | IGUAL (la web además avisa si falla el portapapeles; Android no falla en la práctica) | IGUAL | sin cambios |  |
| O-35 | Facturación · pendiente | Marcar como facturada (tipo, N° y fecha) | `fact:198-221`, `fact:301-331` | `Seg:661-683` | `facturacion` `facturada` (+`tipoDocumento`, `identificadorExterno`, `fecha`) | DISTINTA: (a) la web deshabilita con cambios del receptor sin guardar y la app solo mira lo guardado; (b) ayuda web «Completa y guarda los datos obligatorios del receptor para marcar como Factura, o selecciona Boleta.» … | CERRADA | op/Facturacion.kt:235-272 | (a) Deshabilitado con cambios sin guardar. (b) Ayuda de la web. (c) Máximo 120 y rótulos de la web. (d) «¿Marcar como X?», «El cliente había pedido Y, pero vas a registrar una X.», «Sí, marcar como X… |
| O-36 | Facturación · facturada | Ver el resumen del receptor facturado | `fact:142` (`ResumenReceptor`, `rec:189-210`) | — | — | FALTA_APP | CERRADA | op/Facturacion.kt:140, op/Receptor.kt:150 | Resumen del receptor con los campos no vacíos. |
| O-37 | Facturación · facturada | Volver a pendiente | `fact:133-140` | `Seg:626` | `facturacion` `pendiente` | IGUAL (ninguna confirma) | IGUAL | sin cambios |  |
| O-38 | Seguimiento · todos | Agregar una nota interna y ver la lista | `seg:132-136`, `seg:505-514` | `Seg:689-706` | `comentario` | IGUAL (cambia el formato: la web pone «fecha · usuario: texto» en una línea y la app usa dos) | IGUAL | sin cambios |  |
| O-39 | Notas de pedido · aprobada con notas | Ver el estado de envío a fábrica | `seg:378-400` | `Seg:305-328` | GET `/api/integracion/envios` | DISTINTA (en un envío fallido la web muestra `ultimo_error` como tooltip; la app no dice por qué) | CERRADA | S:302-304 | `ultimo_error` en rojo bajo la píldora «No llegó a la fábrica». |
| O-40 | Despacho · aprobada hasta lista_despacho (`despachoEditable`) | Editar destino, dirección, transportista y entrega | `panel:1506-1615`, `panel:467-470` | `Sec:214-281` | `despacho` (aprobada) / `editar.despacho` (borrador) | DISTINTA (la web guarda campo por campo; la app guarda todo con un botón «Guardar despacho». Los rótulos difieren: web «Destino» y nota «…línea de flete del detalle del pedido.», app «Destino (comuna o ciudad)» y «…líne… | CERRADA | Secciones.kt:226-233 y 257-260 | Muestra el error con «Reintentar». Rótulo «Destino», nota «…del detalle del pedido» y orden igual a la web. |
| O-41 | Despacho · despachada, completada | Ver el despacho en solo lectura | `panel:1506` | `Sec:101`, `Sec:220` | — | IGUAL | IGUAL | sin cambios |  |
| O-42 | Despacho · borrador con Starken | Cotizar con Starken | `panel:1617-1624` | `Sec:278`, `Sec:284-401` | `editar` + `tarifaStarken` | DISTINTA (la web usa `admiteCambios` y la app `editable` del transportista *guardado*; ver B) | JUSTIFICADA | Secciones.kt:283-284 | El `editable` del panel ya es `admiteCambios`, y la web también exige el transportista guardado (`esStarken(actual.despacho?.transporte)`). Lo dejé documentado en un comentario. |
| O-43 | Documentos · cualquiera con PDF | Ver el PDF de la cotización o de una nota | `tot:210-223` (`?ver=1`) | `Sec:572-588`, `Doc:82-152` | GET `/api/documento/[archivo]` | IGUAL (los dos reciben la marca «ANULADA» del servidor, `route.ts:30-34`) | IGUAL | sin cambios |  |
| O-44 | Documentos | Descargar o guardar el PDF | `tot:224-232`, `cot:786-802` | `Doc:129` («Guardar») | GET `/api/documento/[archivo]` (attachment) | IGUAL | IGUAL | sin cambios |  |
| O-45 | Documentos · compartir | Compartir el PDF de la cotización | `cot:913-918` (solo `actual.pdf` y solo si está emitida o aprobada), `tot:233-243` | `PC:133` (`compartible = archivo.startsWith("cotizacion")`), `Doc:128` | — | DISTINTA (la app deja compartir el PDF de una cotización anulada o reemplazada; la web no: «el de una reemplazada o anulada ya no es lo que se ofrece al cliente». Las notas no se comparten en ninguna) | CERRADA | PantallaCotizar.kt:124, 141; P/EstadoPanel.kt:76 | Ver punto 5: Historial sigue pasando `true`. |
| O-46 | Documentos · nota anulada | Ver la marca «Anulada» en la fila | `tot:208` | `Sec:582` | — | IGUAL | IGUAL | sin cambios |  |
| O-47 | Documentos · admin, emitida o aprobada | Cambiar el N° de la cotización | `panel:1691-1695`, `panel:359-369`, `dlg:942-1060` | `Sec:574`, `Sec:590-595`, `Dlg:312-336` | `cambiar_numero` documento `cotizacion` | DISTINTA (diálogo): la web lee `GET /api/accion?numeracion=1` y muestra el último N° de la serie, el tope («puede saltar hasta 1.000…»), el aviso «La serie seguirá desde el N° …» y los errores «Escribe el número nuevo.»… | CERRADA | P/CambiarNumero.kt:54-118 | Lee `api.numeracion()`, con la serie por fábrica, y usa los textos y validaciones de la web. |
| O-48 | Documentos · admin, aprobada, nota vigente | Cambiar el N° de una nota | `panel:1709-1713` (exige `nota.fabrica`) | `Sec:584` (no exige fábrica) | `cambiar_numero` documento `nota` | DISTINTA (con una nota antigua sin fábrica la app lo ofrece y no manda `fabrica`) | CERRADA | P/Documentos.kt:48-49 y 76 | Exige `n.fabrica != null`. |
| O-49 | Documentos · admin | Regenerar el PDF | `cot:808-851` (solo cuando el GET da 404, al ver, descargar o compartir) | `Sec:575`, `Sec:585` (menú «Regenerar PDF» siempre para admin, también en anulada o reemp… | `regenerar_pdf` | DISTINTA (la app lo ofrece a mano aunque el PDF exista, y su confirmación, `VM:858-866`, dice «El archivo ya no está en el servidor», que en ese caso es falso. Web: título «No se encontró el PDF», «El archivo de la nota… | CERRADA | PantallaDocumento.kt:140-162 | Título «No se encontró el PDF», mensaje según cotización o nota, «PDF regenerado.» y vuelve a abrir el PDF en vez de cerrar el visor. Sin permisos de administración: el texto de la web. |
| O-50 | Documentos · sin admin, PDF perdido | Ver «pide a una cuenta administradora…» | `cot:812-817` | `Doc:146` | — | IGUAL (la web lo pone en un aviso y la app en un texto en pantalla) | IGUAL | sin cambios |  |
| O-51 | Documentos · PDF recién generado (nota o emisión) en táctil | Ofrecer «Ver PDF» al generar | `cot:747-762` | (`PC:116`, efecto que abre el documento) | — | IGUAL a grandes rasgos (los textos no se verificaron) | IGUAL | sin cambios |  |
| O-52 | Compartir · fallo | Explicar por qué no se pudo compartir | `compartir.ts:17-22` | `Doc:216-226` (chooser del sistema) | — | SOLO_WEB_JUSTIFICADA (Android usa `Intent.createChooser`: no existe el NotAllowedError de Web Share) | JUSTIFICADA | documentos/PantallaDocumento.kt:238 | Android comparte con `Intent.createChooser`: no existe el `NotAllowedError` de Web Share que explica la web (`compartir.ts:17-22`). |
| H-01 | Historial · todos | Buscar por N°, cliente, RUT, teléfono o producto | `W/historial.tsx:283-296` | `A/historial/PantallaHistorial.kt:142` | GET /api/accion `q` | DISTINTA: placeholder web «Buscar N°, cliente, RUT, teléfono o producto» y app «N°, cliente, RUT o producto». La web quita el prefijo «N°/nro.» con `limpiarTermino` (`W/historial.tsx:63`); la app manda `q.trim()` (`nucl… | CERRADA | PantallaHistorial.kt:119 | Texto de la web; máximo 200; `limpiarTermino` ya lo aplica el núcleo |
| H-02 | Historial · todos | Filtrar por estado o vista (chips Todas…Por facturar) | `W/historial.tsx:35-46,370-382` | `A/historial/HistorialViewModel.kt:22-33`, `PantallaHistorial.kt:151-157` | `estado`, `vencenPronto`, `saldoPendiente`, `porFacturar` | IGUAL (mismas etiquetas y ayudas; la app muestra la ayuda como texto y la web como tooltip) | IGUAL | sin cambios |  |
| H-03 | Historial · todos | Filtrar por fechas Desde y Hasta | `W/historial.tsx:299-318` | `A/historial/PantallaHistorial.kt:264-270` | `desde`, `hasta` | ESCONDIDA: en la app están dentro de la hoja «Filtros» (icono, con contador). Además, el selector de la app no impide un rango invertido (la web usa min/max) | CERRADA | PantallaHistorial.kt:241-246 | «Desde» no pasa de «Hasta» y «Hasta» no baja de «Desde», como min/max de la web |
| H-04 | Historial · rango invertido | Avisar que «Desde» es posterior a «Hasta» | `W/historial.tsx:320-325` | `A/historial/PantallaHistorial.kt:269` | — | DISTINTA (texto): web «La fecha «Desde» es posterior a «Hasta»: corrige el rango para ver resultados.» y app ««Desde» es posterior a «Hasta»: no habrá resultados.» | CERRADA | PantallaHistorial.kt:208 | Texto exacto de la web |
| H-05 | Historial · todos | Filtrar por Seguimiento, Operación y Vendedora | `W/historial.tsx:326-368,484-495` | `A/historial/PantallaHistorial.kt:271-291`, `HistorialViewModel.kt:90` | `comercial`, `operativo`, `vendedora`; GET `vendedoras=1` | DISTINTA: la web elige un solo valor por filtro (select) y la app permite varios (chips). El servidor acepta listas, así que funciona. La app oculta «Vendedora» si la lista no llega | CERRADA | PantallaHistorial.kt:210-231 | Selección única con «Todos»/«Todas»; «Vendedora» se ve siempre, incluida la guardada |
| H-06 | Historial · con resultados | Exportar CSV con los filtros aplicados | `W/historial.tsx:267-277,226-256` | `A/historial/PantallaHistorial.kt:127-138`, `HistorialViewModel.kt:144-157` | GET `formato=csv` | IGUAL en función: la app comparte el archivo con el menú de Android (`ACTION_SEND`). No es SOLO_WEB: la app ya lo tiene | IGUAL | sin cambios |  |
| H-07 | Historial · más de 5.000 filas | Exportar por partes (`parte=N`) | `W/historial.tsx:389-415` | `A/historial/PantallaHistorial.kt:161-167` | GET `formato=csv&parte=N`, 409 `exportacion_por_partes` | DISTINTA: web «Hay N cotizaciones… Descárgalas en K partes, de la más reciente a la más antigua, o acota «Desde» y «Hasta»…» con botones «Parte p: a a b» y «Cerrar». App: «El listado tiene más de 5.000 filas…», botones … | CERRADA | PantallaHistorial.kt:139-147; HistorialViewModel.kt:~150-176; Fila:66-82 | Texto con total y partes, «Parte p: a a b», «Exportando…», «Cerrar». Sobre 5.000 filas ofrece las partes sin pedir nada; si el servidor responde 409, usa su `detalle.total` |
| H-08 | Historial · error de exportación | Mostrar el error de exportación | `W/historial.tsx:384-388` | `A/historial/PantallaHistorial.kt:131` | — | DISTINTA: en la app es un snackbar con el texto alternativo «No se pudo exportar.» | CERRADA | PantallaHistorial.kt:138; HistorialViewModel.kt:170 | El mensaje del servidor queda sobre la lista, como en la web |
| H-09 | Historial · error de carga | Reintentar la carga del listado | `W/historial.tsx:416-423` | `A/historial/PantallaHistorial.kt:171-173` | GET /api/accion | DISTINTA (texto): la app agrega el título «No se pudo cargar el historial». Si falla «cargar más», el error de la app no se ve porque la lista no está vacía (`HistorialViewModel.kt:138`) | CERRADA | PantallaHistorial.kt:149-153 | Error con «Reintentar» sobre la lista, también al fallar «cargar más» |
| H-10 | Historial · vacío | Mostrar el vacío y «Limpiar filtros» | `W/historial.tsx:428-440` | `A/historial/PantallaHistorial.kt:174-178` | — | DISTINTA (texto): web «Sin resultados.» y «Aquí encontrarás las cotizaciones que vayas preparando.»; app «Nada con estos filtros» / «Prueba con otra búsqueda o limpia los filtros.» y «Todavía no hay cotizaciones» / «Las… | CERRADA | PantallaHistorial.kt:157-158 | «Sin resultados.» con «Limpiar filtros», o el texto de vacío de la web |
| H-11 | Historial · fila | Ver datos de la fila | `W/historial.tsx:695-746` | `A/historial/PantallaHistorial.kt:216-253` | — | DISTINTA: la app no muestra «Revisión de N° x», «Reemplazada por N° x», las notas de pedido («Nota …»), la marca Factura/Boleta en aprobadas, el monto pagado junto al estado de pago ni la línea de pasos en borradores (l… | CERRADA | Fila:126-171 | Revisión, reemplazo, notas, Factura/Boleta, «Pago x % · $y» y línea de pasos también en borradores. Cabe en 360 dp (revisé la captura) |
| H-12 | Historial · fila | Agrupar por mes | `W/historial.tsx:208-215` | `A/historial/PantallaHistorial.kt:184` | — | DISTINTA (menor): la app usa `fecha` o, si falta, `creada`; la web solo `fecha`. Si los meses no vienen contiguos, `groupBy` de la app reordena los grupos | CERRADA | Fila:87-95; PantallaHistorial.kt:164 | Grupos en el orden del listado; clave única por grupo |
| H-13 | Historial · cualquier estado | Abrir una cotización | `W/historial.tsx:690-694` | `A/historial/PantallaHistorial.kt:196,219,229`, `navegacion/Navegacion.kt:149` | GET `id=` | IGUAL: un toque en la tarjeta lleva a Cotizar, como `/?cotizacion=` en la web | IGUAL | sin cambios |  |
| H-14 | Historial · fila | Duplicar una cotización | `W/historial.tsx:748-756` | `A/historial/PantallaHistorial.kt:197-200,231` | POST `duplicar` | ESCONDIDA: en la app está dentro del menú «⋮»; en la web es un botón visible. La app tampoco bloquea otros «Duplicar» mientras uno está en curso | JUSTIFICADA | historial/FilaHistorial.kt:126 | Adaptación táctil: en 360 dp la tarjeta no tiene ancho para «Duplicar» y «Ver PDF» como botones; quedan a un toque en «⋮», con el mismo nombre. |
| H-15 | Historial · con PDF | Ver el PDF desde la fila | — | `A/historial/PantallaHistorial.kt:202,230` | GET /api/documento | SOLO_APP | CERRADA | `src/app/historial/fila-historial.tsx:95-118` («Ver PDF» en :96-107); `src/app/historial.tsx:444` usa `FilaHistorial` | Si `q.pdf` existe, aparece un enlace «Ver PDF ↗» a `/api/documento/{pdf}?ver=1` con `target="_blank" rel="noopener"`, el mismo patrón que `panel-totales.tsx`. Su aria-label es «Ver PDF de la cotizaci… |
| H-16 | Historial · encabezado | Ir a Clientes | `W/historial.tsx:264-266` | `A/navegacion/Navegacion.kt:93` (pestaña) | — | IGUAL (en la app es una pestaña) | IGUAL | sin cambios |  |
| H-17 | Historial · conteo | Mostrar el conteo («N resultados» o «N registros») | `W/historial.tsx:261` | `A/historial/PantallaHistorial.kt:137` | — | DISTINTA: la app siempre dice «registro», aunque haya filtros | CERRADA | PantallaHistorial.kt:114 | «resultados» o «registros»; vacío mientras carga, como la web |
| H-18 | Historial · paginación | Cargar más | `W/historial.tsx:459-465` | `A/historial/PantallaHistorial.kt:112-113,206` | `pagina`, `porPagina` | IGUAL (en la app es scroll infinito) | IGUAL | sin cambios |  |
| H-19 | Historial · volver | Recordar filtros y filas al volver | `W/historial.tsx:97-105` | `A/historial/HistorialViewModel.kt:83` | — | DISTINTA: la web los guarda en sessionStorage; la app solo en el ViewModel, que se pierde si el proceso muere | JUSTIFICADA | historial/HistorialViewModel.kt | Equivalente: la web recuerda filtros en sessionStorage (se pierde al cerrar la pestaña); la app, en el ViewModel (se pierde al cerrar la app). |
| H-20 | Historial · refrescar | Deslizar para recargar | — | `A/historial/PantallaHistorial.kt:168` | — | SOLO_APP | JUSTIFICADA | historial/PantallaHistorial.kt:156 | SOLO_APP justificada: deslizar para recargar es el gesto táctil; en la web se recarga la página. |
| H-21 | Papelera | Entrar a la papelera | `W/historial.tsx:45,424-425` | `A/historial/PantallaHistorial.kt:154` | GET `papelera=1` | IGUAL (en la app es una pantalla aparte) | IGUAL | sin cambios |  |
| H-22 | Papelera | Buscar en la papelera | `W/historial.tsx:289` | `A/historial/PantallaPapelera.kt:101` | `papelera=1&q` | DISTINTA: placeholder «Buscar cliente o producto en la papelera» frente a «Buscar cliente o producto». La app no aplica `limpiarTermino` | CERRADA | PantallaPapelera.kt:146 | Texto de la web; máximo 200 |
| H-23 | Papelera | Mostrar el plazo de vaciado | `W/historial.tsx:584-589` | `A/historial/PantallaPapelera.kt:96-100` | `plazoDias` | DISTINTA (texto): web «Los borradores eliminados se guardan N días en la papelera; después se borran para siempre y ya no se pueden restaurar.» y app «…quedan aquí N días y después se borran. Al restaurar uno vuelve con… | CERRADA | PantallaPapelera.kt:147-153 | Texto de la web con `plural`, solo tras la primera respuesta |
| H-24 | Papelera · vacía o sin coincidencias | Mostrar el mensaje de vacío | `W/historial.tsx:614-619` | `A/historial/PantallaPapelera.kt:106` | — | DISTINTA: la app no distingue la búsqueda sin resultados; siempre dice «La papelera está vacía» | CERRADA | PantallaPapelera.kt:165-170 | — |
| H-25 | Papelera · fila | Restaurar un borrador | `W/historial.tsx:559-579,648-656` | `A/historial/PantallaPapelera.kt:79-92,130` | POST `restaurar_borrador` (id, actualizada) | DISTINTA: web «Borrador de {cliente} restaurado: volvió al historial.» con el enlace «Abrirlo» y los `avisos` del servidor; app «Borrador restaurado.» con «Abrirlo», sin `avisos`. La web relee con `no_encontrada` o `ver… | CERRADA | PantallaPapelera.kt:96-115, 155-160, 225 | Aviso de la web con «Abrirlo» y los `avisos` del servidor; relee ante `no_encontrada`/`version_obsoleta`; un «Restaurar» a la vez. No hizo falta tocar SI-2: la pantalla llama `api.accion` y ese `Resu… |
| H-26 | Papelera · fila | Ver datos del borrador | `W/historial.tsx:626-647` | `A/historial/PantallaPapelera.kt:109-129` | — | DISTINTA (menor): la app no muestra «Sin número», la píldora «Borrador» ni el encabezado «Borradores eliminados · N» (tiene el subtítulo con el conteo) | CERRADA | PantallaPapelera.kt:175, 192-228 | «Sin número», píldora «Borrador», «Borradores eliminados · N» |
| H-27 | Papelera · error o paginación | Reintentar y cargar más | `W/historial.tsx:604-611,660-666` | `A/historial/PantallaPapelera.kt:102,133` | `pagina` | DISTINTA: la app no tiene «Reintentar» y su botón dice «Cargar más» sin «(x de N)» | CERRADA | PantallaPapelera.kt:161, 178-184 | «Reintentar» y «Cargar más (x de N)»; la paginación ya no espera 300 ms |
| H-28 | Historial · fila | Ver la actividad | `W/historial.tsx:757`, `W/actividad.tsx:18-71` | `A/historial/PantallaHistorial.kt:232,309-339` | GET `id=` → `eventos` | ESCONDIDA: en la app está en el menú «⋮»; la web la despliega en la fila | JUSTIFICADA | historial/PantallaHistorial.kt:183,194 | Adaptación táctil: la actividad se abre en una hoja desde «⋮» en vez de desplegarse dentro de la fila (no cabe en 360 dp). |
| H-29 | Actividad · sin eventos | Mostrar el vacío de actividad | `W/actividad.tsx:49-52` | — | — | FALTA_APP: con 0 eventos la app muestra la hoja vacía | CERRADA | Fila:183 | — |
| H-30 | Actividad · evento | Mostrar el detalle del evento | `W/actividad.tsx:55-66` | `A/historial/PantallaHistorial.kt:326-334` | — | DISTINTA (menor): orden visual tipo, detalle y «fecha · usuario» en la app, frente a fecha, «tipo · usuario» y detalle en la web. La app agrega autoría en el título «Actividad de la N° x». No se relee si cambia la versi… | CERRADA | Fila:174-196 | Orden fecha, «tipo · usuario», detalle. La fecha da lo mismo que `toLocaleString('es-CL')` de Node (ICU 78), p. ej. «4 sept 2026, 11:07 p. m.»; probado. Se relee si cambia `actualizada` |
| H-31 | Clientes | Buscar clientes | `W/clientes/pantalla-clientes.tsx:161-171` | `A/clientes/PantallaClientes.kt:134` | GET /api/clientes `directorio=1&q&pagina` | DISTINTA (texto): web «Buscar por nombre o RUT» (máx. 100) y app «Buscar nombre, RUT, comuna o teléfono», sin límite visible | CERRADA | PantallaClientes.kt:121 | — |
| H-32 | Clientes · vacío o error | Mostrar el vacío y reintentar | `W/clientes/pantalla-clientes.tsx:178-193` | `A/clientes/PantallaClientes.kt:135,139-143` | — | DISTINTA: web «Ningún cliente coincide con la búsqueda.» y «Agrega clientes frecuentes con «Nuevo cliente» o prepara cotizaciones para verlos aquí.»; app «Sin coincidencias» y «Todavía no hay clientes»… La app no tiene … | CERRADA | PantallaClientes.kt:122-133 | Textos de la web y «Reintentar»; la primera carga es inmediata |
| H-33 | Clientes · fila | Ver la ficha: datos, documento habitual y cotizaciones | `W/clientes/cliente-fila.tsx:37-101` | `A/clientes/PantallaClientes.kt:200-239` | — | DISTINTA: la app no muestra «Sin cotizaciones todavía.» ni «Se muestran las N más recientes. Las demás se buscan en el Historial.». La app muestra el documento habitual también a clientes no registrados | CERRADA | PantallaClientes.kt:207, 237, 251-254 | Documento habitual solo en registrados; orden y textos de cliente-fila.tsx; «Historial» lleva a la pestaña |
| H-34 | Clientes · cotización | Abrir una cotización del cliente | `W/clientes/cliente-fila.tsx:81` | `A/clientes/PantallaClientes.kt:152,228` | — | IGUAL | IGUAL | sin cambios |  |
| H-35 | Cotizar · emitida abierta desde el historial | Dejar «Modificar» a un toque | `W/cotizacion-panel.tsx:617-633` | `A/cotizar/Panel.kt:120-126` | — (el primer cambio crea una revisión) | DISTINTA: las dos cumplen (aviso y botón «Modificar» en el panel). Regla: la web exige además `esEditable(actual)` y la app solo `estado == EMITIDA`. Texto: la web dice «Para cambiarla se crea una revisión…» y la app «N… | CERRADA | cotizar/Panel.kt:136-140; cotizar/panel/EstadoPanel.kt:66-68 | Misma condición `EMITIDA && esEditable(q)` y mismos textos que la web (ver C.1). |
| H-36 | Clientes · cabecera | Crear un cliente nuevo | `W/clientes/pantalla-clientes.tsx:152-154` | `A/clientes/PantallaClientes.kt:131,143` | POST /api/clientes | DISTINTA (texto): «Nuevo cliente» frente a «Nuevo» / «Crear cliente» | CERRADA | PantallaClientes.kt:119 | — |
| H-37 | Clientes · registrado | Editar el cliente | `W/clientes/cliente-fila.tsx:62-64`, `dialogo-cliente.tsx:28-33` | `A/clientes/PantallaClientes.kt:241,316` | PATCH /api/clientes (id, actualizado) | DISTINTA (texto): título «Editar cliente: {nombre}» frente a «Editar cliente»; botón «Guardar cliente» frente a «Guardar»; la app no tiene «Guardando…» | CERRADA | Hoja:71, 222 | Además los rótulos de la web («Nombre *», «Comuna», «Notas (opcional)») |
| H-38 | Clientes · solo en cotizaciones | Guardar como cliente | `W/clientes/pantalla-clientes.tsx:204-216` | `A/clientes/PantallaClientes.kt:241,257` | POST /api/clientes | DISTINTA: título web «Guardar como cliente frecuente» y app «Nuevo cliente frecuente» | CERRADA | Hoja:72 | — |
| H-39 | Diálogo de cliente | Validar el nombre, el RUT y el correo | `W/clientes/dialogo-cliente.tsx:128-151` | `A/clientes/PantallaClientes.kt:272-279` | — | DISTINTA (texto): RUT web «Revisa el RUT (ej. 76.543.210-3) o déjalo vacío.» y app «El RUT no es válido. Revísalo.»; correo web «Revisa el correo electrónico (ej. facturas@empresa.cl).» y app «El correo no es válido.»; … | CERRADA | Hoja:127-139, 150 | Textos de la web y se envía `normalizarRut`; el receptor se envía como `editableAReceptor` |
| H-40 | Diálogo de cliente | Resolver un RUT duplicado | `W/clientes/dialogo-cliente.tsx:184-188,301-310` | `A/clientes/PantallaClientes.kt:305,337` | 409 `rut_duplicado` (`detalle.clienteExistente`) | FALTA_APP: la app no tiene el botón «Abrir ficha existente» | CERRADA | Hoja:160-162, 217 | Lee `detalle.clienteExistente` y abre esa ficha en modo edición |
| H-41 | Diálogo de cliente | Ver la ayuda del formulario | `W/clientes/dialogo-cliente.tsx:295-297` | — | — | FALTA_APP | CERRADA | Hoja:211 | — |
| H-42 | Diálogo de cliente | Copiar los datos del cliente al receptor | `W/clientes/dialogo-cliente.tsx:109-119` | `A/clientes/PantallaClientes.kt:332-334` | — | DISTINTA (menor): la web normaliza el RUT y aplica trim; la app no | CERRADA | Hoja:195-198 | Botón «Copiar datos de la ficha», RUT normalizado y recortado; agregué la nota del receptor de la web |
| H-43 | Clientes · registrado, admin | Eliminar el cliente | `W/clientes/pantalla-clientes.tsx:111-141` | `A/clientes/PantallaClientes.kt:166-185,242` | DELETE /api/clientes (id, actualizado) | DISTINTA: título web «¿Eliminar a «X»?» y app «Eliminar a X». Mensaje web «Dejará de aparecer en el registro de clientes frecuentes. Las cotizaciones existentes y sus PDF no se borran ni cambian.»; app «Sale de Clientes… | CERRADA | PantallaClientes.kt:160-188 | Textos de la web; se envía aunque falte `actualizado` (con `api.enviarJson` DELETE); «Eliminando…» |
| H-44 | Clientes · guardado | Confirmar el guardado | `W/clientes/pantalla-clientes.tsx:238-242` | `A/clientes/PantallaClientes.kt:302` | — | DISTINTA (texto): «Cambios guardados en «X».» y «Cliente frecuente «X» guardado.» en la web; «Cliente actualizado.» y «Cliente guardado.» en la app | CERRADA | PantallaClientes.kt:157 | Se muestran como snackbar; en la web es un aviso en la página |
| H-45 | Clientes · cabecera | Volver al historial | `W/clientes/pantalla-clientes.tsx:155-157` | — | — | SOLO_WEB_JUSTIFICADA: en la app Clientes e Historial son pestañas (`Navegacion.kt:93`) | JUSTIFICADA | navegacion/Navegacion.kt:93 | En la app Clientes e Historial son pestañas: no hace falta «Volver al historial». |
| H-46 | API | Numeración manual | — (no se usa en mis archivos) | `nucleo/api/ApiNeltume.kt:200` | GET `numeracion=1` (solo admin) | Fuera de mi área (diálogo de emitir) | CERRADA | cotizar/Dialogos.kt (emitir) y cotizar/panel/CambiarNumero.kt:54-118 | `GET /api/accion?numeracion=1` lo usan el diálogo de emitir (número a mano con último usado y tope) y «Cambiar N°», como la web (ver O-47). |
| H-47 | API | Autocompletar y ficha por RUT o por id | — (no se usa en mis archivos) | `nucleo/api/ApiNeltume.kt:225,231` | GET /api/clientes `q`, `excluir`, `rut`; `id=` | Fuera de mi área (formulario de cotización). No encontré uso de `?id=` en la app | CERRADA | cotizar/operacion/Receptor.kt:77,107-139; cotizar/Dialogos.kt (aprobación) | Ficha por RUT y sugerencias de clientes se usan en facturación y en la aprobación, como la web (ver O-30 y O-31). |
| K-01 | Ayuda · «Líneas repetidas…» | Convertir una línea del catálogo en producto especial desde «Editar detalles» | W/ayuda/page.tsx:191-193; W/cotizacion-panel.tsx:1253 | A/ayuda/PantallaAyuda.kt:112 (solo el texto). La app solo tiene «Cotizar como especial» e… | `POST /api/accion` (convertir ítem) | DISTINTA (la ayuda describe algo que la app no hace) | CERRADA | PantallaAyuda.kt:112 | Describe «⋮» → «Editar detalles» → «Convertir en producto especial». Si no se integra SI-1, el texto describe un botón que no existe |
| K-02 | Ayuda · «Cómo deshacer» | Deshacer con Ctrl/⌘ + Z | W/ayuda/page.tsx:288 | A/ayuda/PantallaAyuda.kt:139; botones Deshacer y Rehacer en A/cotizar/Panel.kt:235-236 | — | DISTINTA (atajo de teclado que no existe en el teléfono) | CERRADA | PantallaAyuda.kt:139 | Sin atajo; nombra el botón «Deshacer» junto a «Productos» |
| K-03 | Ayuda · paso 1 | «(en el teléfono, «+ Producto»)» y «en la pestaña «Cotización»» | W/ayuda/page.tsx:66-67 | A/ayuda/PantallaAyuda.kt:73 | — | DISTINTA (texto copiado de la web móvil; no comprobé el rótulo «+ Producto» en la app) | CERRADA | PantallaAyuda.kt:73 (también 113 y 114) | «+ Producto» (A/cotizar/Panel.kt:239) y pestañas «Pedido»/«Cotización» (PantallaCotizar.kt:150-154) |
| K-04 | Ayuda · «Varios productos seguidos» | «Agregar y seguir» … «sin cerrar la ventana» | W/ayuda/page.tsx:201-202 | A/ayuda/PantallaAyuda.kt:114; el botón existe en A/cotizar/AgregarProducto.kt:307 | — | DISTINTA (solo la palabra; la función es igual) | CERRADA | PantallaAyuda.kt:114 | — |
| K-05 | Ayuda · «A quién pedir ayuda» | Enlace a Ajustes → Mi cuenta | W/ayuda/page.tsx:338 (`/ajustes`) | A/ayuda/PantallaAyuda.kt:152, 203-206 | — | IGUAL | IGUAL | sin cambios |  |
| K-06 | Ayuda · resto | Índice, pasos 2-9, estados, catálogo, palabras, demás puntos de «Cómo deshacer», contacto | W/ayuda/page.tsx:29-345 | A/ayuda/PantallaAyuda.kt:72-165 | — | IGUAL (texto idéntico; cada botón citado existe en la app: Repartir entre fábricas Seguimiento.kt:343, Volver al paso anterior :298, Deshacer aprobación :358, Copiar datos para facturar :623, Volver a pendiente :626, Ca… | IGUAL | sin cambios |  |
| K-07 | Navegación · entrada a la ayuda | Abrir «Cómo funciona» | W/encabezado.tsx:128-139 (menú de cuenta) | A/ajustes/PantallaAjustes.kt:125-130 (Ajustes → Ayuda) | — | DISTINTA (otro lugar; válido en el teléfono) | JUSTIFICADA | ajustes/PantallaAjustes.kt:125-130 | En el teléfono no hay menú de cuenta en un encabezado: «Cómo funciona» vive en Ajustes, que es donde está la cuenta. |
| K-08 | Navegación · pestañas | Ir a Cotizar, Historial, Catálogo, Ajustes (y Clientes) | W/encabezado.tsx:19-24 (no lista Clientes) | A/navegacion/Navegacion.kt:90-95 (incluye CLIENTES) | — | DISTINTA (la web no tiene Clientes en el encabezado) | JUSTIFICADA | navegacion/Navegacion.kt:90-95 | Clientes es una pestaña en la app; en la web se llega con el botón «Clientes» del Historial. Mismo número de toques. |
| K-09 | Navegación · chat esperando | Bloquear la navegación con el aviso «Espera la respuesta del asistente o cancélala» | W/encabezado.tsx:26, 91-94 | — (Navegacion.kt no tiene bloqueo) | — | FALTA_APP | JUSTIFICADA | RaizApp.kt:92; cotizar/CotizadorViewModel.kt:138 | La web bloquea navegar porque salir de la página corta la respuesta. En la app el cotizador vive mientras la app está abierta (un ViewModel por cuenta en RaizApp), así que cambiar de pestaña no corta… |
| K-10 | Encabezado · logo | Mostrar el logo configurado (`/api/logo`) | W/encabezado.tsx:62 | A/navegacion/Navegacion.kt:291-296 (siempre `R.drawable.logo_neltume`) | GET `/api/logo` | DISTINTA (la app ignora el logo personalizado) | CERRADA | Navegacion.kt:292, 322-347 | `AsyncImage` de `api/logo` con el cargador de imágenes de la sesión (SVG); si falla, el drawable. Solo se ve en el riel lateral de tablet: en el teléfono la app no muestra logo |
| K-11 | Ajustes · cuenta | Cerrar sesión | W/logout-button.tsx:9-29 (sin confirmación) | A/ajustes/PantallaAjustes.kt:106-112, 161-173 (con confirmación) | POST `/api/auth/sign-out` | DISTINTA (la app pide confirmar) | JUSTIFICADA | ajustes/PantallaAjustes.kt:106-112 | Adaptación táctil: «Cerrar sesión» está al alcance del pulgar y la sesión dura 12 h; un toque accidental obligaría a volver a escribir la contraseña. Mismo texto de botón. |
| K-12 | Ajustes · Mi cuenta | Cambiar la contraseña (validaciones, textos, «Descartar») | W/cambiar-clave.tsx:35-125 | A/ajustes/MiCuenta.kt:105-217; nucleo ApiNeltume.kt:121-135 | POST `/api/auth/change-password` | IGUAL (400 → «La contraseña actual no es correcta.» en ApiNeltume.kt:130) | IGUAL | sin cambios |  |
| K-13 | Ajustes · Mi cuenta | Ver y cerrar sesiones, «Cerrar las demás» | W/ajustes/sesiones.tsx:48-152 | A/ajustes/MiCuenta.kt:221-264 | GET y POST `/api/sesiones` (`cerrar`, `cerrar-demas`) | DISTINTA (la app confirma «Cerrar esta sesión», MiCuenta.kt:256-260; la web sale directo) | JUSTIFICADA | ajustes/MiCuenta.kt:256-260 | Igual que K-11, para cerrar la sesión propia desde «Sesiones abiertas». |
| K-14 | Ajustes · navegación | Secciones e ids (cuenta … usuarios; fábrica y usuarios solo para quien administra) | W/ajustes/secciones.ts:3-12 | A/ajustes/Comunes.kt:120-127 | — | IGUAL | IGUAL | sin cambios |  |
| K-15 | Ajustes · cambios sin guardar | Marcar la sección y avisar al salir | W/ajustes/pantalla-ajustes.tsx:19, 79-98, 116-120 | A/ajustes/Comunes.kt:102, 178, 228 | — | IGUAL | IGUAL | sin cambios |  |
| K-16 | Ajustes · Asistente | Leer, guardar y quitar la clave; probar; lista de modelos; «Avanzado» | W/configuracion-ia.tsx:102, 168, 468 | A/ajustes/Asistente.kt:207, 219, 273, 290, 312, 338 | `/api/ajustes` (guardar, guardar-clave, quitar-clave), `/api/ajustes/modelos`, … | IGUAL (en endpoints; controles no revisados uno por uno) | IGUAL | sin cambios |  |
| K-17 | Ajustes · Empresa | Subir o quitar el logo SVG (≤48 KB, rechaza script, foreignObject, on*, javascript:) | W/ajustes/configuracion-negocio.tsx:186-237 | A/ajustes/Negocio.kt:354-376, 474-476 | POST `/api/configuracion-negocio` | IGUAL | IGUAL | sin cambios |  |
| K-18 | Ajustes · Precios, Cotizaciones, Starken | Editar la configuración comercial y Starken | W/ajustes/configuracion-negocio.tsx; W/ajustes/starken.tsx | A/ajustes/Negocio.kt:101; A/ajustes/Starken.kt:166, 246 | `/api/configuracion-negocio`, `/api/starken` | IGUAL (en endpoints) | IGUAL | sin cambios |  |
| K-19 | Ajustes · Conexión con la fábrica | Probar la conexión, refrescar, ver el PDF de una prueba | W/ajustes/conexion-fabrica.tsx:39, 56, 173 | A/ajustes/ConexionFabrica.kt:127, 163, 289 | `/api/ajustes/conexion`, `/api/ajustes/conexion/pruebas/[id]` | IGUAL | IGUAL | sin cambios |  |
| K-20 | Ajustes · Usuarios | Editar, activar o desactivar, restablecer la clave, crear cuenta, registro | W/ajustes/usuarios.tsx:65, 105; W/ajustes/crear-usuario.tsx:46 | A/ajustes/Usuarios.kt:173, 214, 255, 275, 285, 316 | GET, PATCH y POST `/api/usuarios` (editar, activar, desactivar, restablecer-cla… | IGUAL | IGUAL | sin cambios |  |
| K-21 | Ajustes · pie | Ver la versión instalada | — | A/ajustes/PantallaAjustes.kt:147-149 (`BuildConfig.VERSION_NAME`, p. ej. «1.4.0») | — | SOLO_APP | JUSTIFICADA | ajustes/PantallaAjustes.kt:147-149 | SOLO_APP justificada: la web no tiene un binario instalado; su versión es la del servidor. |
| K-22 | Actualización | Avisar de versión nueva, descargar, verificar sha256, instalar; bloqueo bajo la mínima | — | A/actualizacion/Actualizacion.kt:87-145, 152-206 | GET `/api/app/version`, GET `/api/app/apk` | SOLO_APP | JUSTIFICADA | actualizacion/Actualizacion.kt | SOLO_APP justificada: autoactualización del APK; no aplica a una página. |
| K-23 | Ingreso | Iniciar sesión (validaciones y errores 401/429) | W/login/login-form.tsx:41-43, 68-69 | A/sesion/PantallaIngreso.kt:193-195; nucleo ApiNeltume.kt:99-107 | POST `/api/auth/sign-in/email` | IGUAL | IGUAL | sin cambios |  |
| K-24 | Ingreso | Texto de ayuda «Si no tienes acceso, solicita una cuenta a la persona responsable.» | W/login/login-form.tsx:146 | — | — | FALTA_APP | CERRADA | sesion/PantallaIngreso.kt:246 | Más «Ingresando…» en el botón |
| K-25 | Ingreso · sesión vencida | Aviso de sesión expirada | W/login/mensajes.ts:6-10 («Tu sesión expiró. Vuelve a ingresar; tu borrador se conservó.») | A/sesion/PantallaIngreso.kt:225-228 (título «Tu sesión expiró» + «Vuelve a ingresar para … | — | DISTINTA (texto) | JUSTIFICADA | sesion/PantallaIngreso.kt:225-228 | La app conserva toda la pantalla (no solo el borrador del chat), así que el texto de la web («tu borrador se conservó») sería inexacto. |
| K-26 | Ingreso | Guardar o leer la contraseña en el gestor del teléfono | — | A/sesion/PantallaIngreso.kt:215-222 | — | SOLO_APP | JUSTIFICADA | sesion/PantallaIngreso.kt:215-222 | SOLO_APP justificada: en la web lo hace el gestor de contraseñas del navegador (`autocomplete`). |
| K-27 | Primer arranque | Crear la primera cuenta (validaciones) | W/login/mensajes.ts:41-49 | A/sesion/PantallaIngreso.kt:262-268 | GET y POST `/api/primer-arranque` | IGUAL | IGUAL | sin cambios |  |
| K-28 | Primer arranque | Rótulos e instrucciones | W/login/primera-cuenta.tsx:76-87 («PRIMER USO · CUENTA ADMINISTRADORA»; intro «Este cotiz… | A/sesion/PantallaIngreso.kt:296-307 (sin la línea «PRIMER USO…», otra intro, sin el coman… | — | DISTINTA (textos) | CERRADA | PantallaIngreso.kt:300-322 | Todos los textos y límites de la web y «Creando la cuenta…». Errores del servidor por campo como `campoDelError` (solo 400/403) |
| K-29 | Catálogo · secciones | Orden y permisos de las secciones | W/catalogo/secciones.ts:2-9 (Consultar, Importar, Agregar…); W/catalogo/pantalla-catalogo… | A/catalogo/PantallaCatalogo.kt:51-61 (Consultar, Agregar, Importar…) | — | DISTINTA (orden; los permisos coinciden) | CERRADA | PantallaCatalogo.kt:53-54 | Prueba de orden en CapturasIngresoTest |
| K-30 | Catálogo · permisos por URL | Entrar a «modelos» sin ser admin | W/catalogo/page.tsx:23 (`administrable` no incluye `modelos`) | A/catalogo/PantallaCatalogo.kt:132 (lo bloquea) | `duplicar_modelo` y `renombrar_modelo` exigen admin (W/api/catalogo/route.ts:27… | DISTINTA (la web muestra la sección a quien no administra si la pide por URL) | CERRADA | `src/app/catalogo/seccion-pedida.ts:7-18`; `src/app/catalogo/page.tsx:27` | Se agregó `'modelos'` al conjunto de secciones de administración. La regla pasó a la función pura `seccionPedida` para poder probarla. |
| K-31 | Catálogo · Consultar | Buscar, filtrar por familia, limpiar filtros, ver grupos, «Cotizar» | W/catalogo-consulta.tsx:13-193 | A/catalogo/Consultar.kt:74-326 | GET `/api/catalogo?q&familia` | IGUAL (la app agrega «Borrar búsqueda», :167) | IGUAL | sin cambios |  |
| K-32 | Catálogo · Importar | Vista previa, confirmar, «Volver a la planilla anterior», desplegables | W/catalogo/importar-catalogo.tsx:101-251, 346-371 | A/catalogo/ImportarCatalogo.kt:213, 292-333, 391-563 | GET y POST `/api/catalogo/importar`; `volver_planilla` | IGUAL | IGUAL | sin cambios |  |
| K-33 | Catálogo · Agregar, Modelos, Gestionar, Nombres y alias | Alta (mensaje, manual, confirmar, cancelar), modelos, editar, eliminar, restaurar, alias | W/alta-producto.tsx:175-185; W/modelos-catalogo.tsx:40; W/gestion-manuales.tsx:139-443; W… | A/catalogo/AltaProducto.kt:227-361; ModelosCatalogo.kt:122-361; GestionCatalogo.kt:245-51… | POST `/api/catalogo` (todos los `tipo` salvo `listar_manuales`); `/api/catalogo… | IGUAL (en endpoints) | IGUAL | sin cambios |  |
| K-34 | Servidor | `tipo: listar_manuales` | — | — | W/api/catalogo/route.ts:60, 297 | SOLO_WEB_JUSTIFICADA (nadie lo llama: código muerto) | JUSTIFICADA | — | `listar_manuales` no lo llama ninguna de las dos (código muerto del servidor). |
| K-35 | Servidor | Estado del sistema | — | — | GET `/api/salud` (Compose y quien administra) | SOLO_WEB_JUSTIFICADA (chequeo de infraestructura; ninguna pantalla lo usa) | JUSTIFICADA | — | `/api/salud` es el chequeo de infraestructura del contenedor; ninguna pantalla de las dos lo usa. |
| K-36 | Servidor | Prueba de conexión entrante firmada con HMAC | — | — | POST `/api/integrations/neltume/connection-tests` | SOLO_WEB_JUSTIFICADA (de servidor a servidor, sin sesión) | JUSTIFICADA | — | Prueba de conexión de servidor a servidor (HMAC), sin sesión. |
| K-37 | Seguimiento · envíos | Leer los envíos a la fábrica | W/seguimiento-operacion.tsx:89 | A/cotizar/Seguimiento.kt:155 | GET `/api/integracion/envios` | IGUAL | IGUAL | sin cambios |  |
| K-38 | 404 / ruta antigua | Página 404 «No encontramos esa página»; `/configuracion` redirige | W/not-found.tsx:7-17; W/configuracion/page.tsx:10-13 | — | — | SOLO_WEB_JUSTIFICADA (rutas de URL; la app no tiene URLs) | JUSTIFICADA | — | Página 404 y redirección de una URL antigua: la app no tiene URLs. |

## Pruebas

Corridas completas y sin filtros sobre `feat/paridad-app-web` (worktree de integración, `a2d49f3`). La línea base en `main` (`215b2c1`) estaba en verde: typecheck, vitest con 114 archivos y 1714 pruebas, y `:nucleo:test :app:testDebugUnitTest`.

| Suite | Resultado |
|---|---|
| `npm run typecheck` | sin errores |
| `npm run lint` | 0 errores; 2 avisos que ya estaban en `main`, en archivos que esta rama no toca (`src/app/dialogo.tsx:27`, `tests/notas-por-fabrica.test.ts:122`) |
| `npm test` (vitest) | 116 archivos pasan y 1 se omite; 1731 pruebas pasan y 1 se omite |
| `npm test` (E2E web en paralelo) | aceptación 14, flujos-1 22 y flujos-2 74: todas pasan |
| `./gradlew :nucleo:test :app:testDebugUnitTest :app:assemblePruebaR8` | BUILD SUCCESSFUL: núcleo 10 pruebas y app 103 pruebas, 0 fallas; APK `app-pruebaR8.apk` generado |
| `sh android/scripts/e2e.sh` | BUILD SUCCESSFUL: `GuionCincoMinutosTest` y `ParidadAppWebTest` pasan; el verificador del PDF también |

**E2E de Android** (`android/app/src/androidTest/.../ParidadAppWebTest.kt`), un solo flujo con estado:
1. Crea un borrador con una puerta del catálogo.
2. Cambia su descripción.
3. La convierte en producto especial.
4. Le cambia el nombre.
5. Agrega flete (descripción, 2 × $15.000).
6. Emite.
7. Toca «Modificar» y cambia una cantidad.
8. Comprueba que se creó la revisión en borrador con `origen`, la emite y comprueba que la original quedó «reemplazada» con su PDF.
9. Abre el PDF de la revisión.

Después, `scripts/e2e-movil-pdf.ts` comprueba por la API del servidor de pruebas que ese PDF trae el nombre editado y la línea de flete. Salida: `✓ Revisión N° 325 (origen N° 324) emitida; la N° 324 quedó reemplazada; el PDF trae «Castaya vidriada E2E» y «Flete a Temuco E2E».`. También pasa la E2E que ya existía (`GuionCincoMinutosTest`), adaptada a los textos nuevos.

En el paso 4 la E2E vacía también la descripción: con una descripción escrita a mano, el PDF imprime esa descripción y no el nombre. Así lo define `descripcionAGuardar`, igual en la web.

## Tamaño de archivos

Ningún archivo nuevo o modificado pasa de 500 líneas, salvo los que ya pasaban, y ninguno de esos creció. `wc -l` en `main` y después, para los 125 archivos de código y pruebas tocados:

| Archivo | main | después |
|---|---|---|
| `android/app/src/androidTest/kotlin/cl/puertasneltume/cotizador/GuionCincoMinutosTest.kt` | 103 | 107 |
| `android/app/src/androidTest/kotlin/cl/puertasneltume/cotizador/ParidadAppWebTest.kt` | nuevo | 223 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/ajustes/Asistente.kt` | 777 | 777 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/ajustes/Comunes.kt` | 512 | 504 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/ajustes/Negocio.kt` | 916 | 899 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/ajustes/PantallaAjustes.kt` | 217 | 221 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/ajustes/Starken.kt` | 415 | 415 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/ajustes/Usuarios.kt` | 648 | 645 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/ayuda/PantallaAyuda.kt` | 343 | 343 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/catalogo/AltaPendiente.kt` | nuevo | 59 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/catalogo/AltaPiezas.kt` | nuevo | 150 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/catalogo/AltaProducto.kt` | 669 | 591 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/catalogo/Comunes.kt` | 300 | 303 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/catalogo/ConfiguracionCatalogo.kt` | 870 | 850 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/catalogo/Consultar.kt` | 331 | 331 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/catalogo/GestionCatalogo.kt` | 584 | 577 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/catalogo/ImportarCatalogo.kt` | 600 | 600 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/catalogo/ModelosCatalogo.kt` | 398 | 395 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/catalogo/PantallaCatalogo.kt` | 156 | 156 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/catalogo/ProbarReconocimiento.kt` | nuevo | 53 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/catalogo/Vacios.kt` | nuevo | 50 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/clientes/HojaCliente.kt` | nuevo | 217 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/clientes/PantallaClientes.kt` | 345 | 258 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/cotizar/AgregarProducto.kt` | 387 | 425 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/cotizar/Chat.kt` | 623 | 525 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/cotizar/CotizadorViewModel.kt` | 878 | 874 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/cotizar/DetalleItem.kt` | 227 | 188 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/cotizar/Dialogos.kt` | 354 | 372 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/cotizar/Item.kt` | 325 | 345 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/cotizar/Panel.kt` | 350 | 311 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/cotizar/PantallaCotizar.kt` | 312 | 332 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/cotizar/Referencias.kt` | 233 | 272 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/cotizar/Secciones.kt` | 623 | 460 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/cotizar/Seguimiento.kt` | 706 | 430 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/cotizar/item/BloquesDetalle.kt` | nuevo | 164 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/cotizar/item/FormularioItem.kt` | nuevo | 214 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/cotizar/item/MedidaTarjeta.kt` | nuevo | 79 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/cotizar/item/PreguntasItem.kt` | nuevo | 40 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/cotizar/item/ReglasItem.kt` | nuevo | 151 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/cotizar/operacion/Dialogos.kt` | nuevo | 236 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/cotizar/operacion/Facturacion.kt` | nuevo | 280 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/cotizar/operacion/Pagos.kt` | nuevo | 123 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/cotizar/operacion/Pasos.kt` | nuevo | 113 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/cotizar/operacion/Receptor.kt` | nuevo | 161 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/cotizar/panel/BarraTotal.kt` | nuevo | 152 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/cotizar/panel/CambiarNumero.kt` | nuevo | 92 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/cotizar/panel/Documentos.kt` | nuevo | 120 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/cotizar/panel/EstadoPanel.kt` | nuevo | 101 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/cotizar/panel/Flete.kt` | nuevo | 121 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/cotizar/panel/PreguntasChat.kt` | nuevo | 168 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/cotizar/panel/Totales.kt` | nuevo | 128 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/diseno/Campos.kt` | 210 | 213 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/documentos/PantallaDocumento.kt` | 283 | 296 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/historial/FilaHistorial.kt` | nuevo | 209 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/historial/HistorialViewModel.kt` | 164 | 186 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/historial/PantallaHistorial.kt` | 339 | 262 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/historial/PantallaPapelera.kt` | 138 | 228 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/navegacion/Navegacion.kt` | 325 | 347 |
| `android/app/src/main/kotlin/cl/puertasneltume/cotizador/sesion/PantallaIngreso.kt` | 369 | 383 |
| `android/app/src/test/kotlin/cl/puertasneltume/cotizador/CapturasItemsTest.kt` | nuevo | 265 |
| `android/app/src/test/kotlin/cl/puertasneltume/cotizador/CapturasOperacionTest.kt` | nuevo | 197 |
| `android/app/src/test/kotlin/cl/puertasneltume/cotizador/CapturasPanelTest.kt` | nuevo | 181 |
| `android/app/src/test/kotlin/cl/puertasneltume/cotizador/catalogo/CapturasAltaTest.kt` | nuevo | 93 |
| `android/app/src/test/kotlin/cl/puertasneltume/cotizador/clientes/ClientesTest.kt` | nuevo | 82 |
| `android/app/src/test/kotlin/cl/puertasneltume/cotizador/cotizar/item/DetalleItemTest.kt` | nuevo | 250 |
| `android/app/src/test/kotlin/cl/puertasneltume/cotizador/cotizar/operacion/OperacionTest.kt` | nuevo | 122 |
| `android/app/src/test/kotlin/cl/puertasneltume/cotizador/cotizar/panel/ReglasPanelTest.kt` | nuevo | 175 |
| `android/app/src/test/kotlin/cl/puertasneltume/cotizador/historial/CapturasHistorialTest.kt` | nuevo | 79 |
| `android/app/src/test/kotlin/cl/puertasneltume/cotizador/historial/HistorialTextosTest.kt` | nuevo | 69 |
| `android/app/src/test/kotlin/cl/puertasneltume/cotizador/sesion/CapturasIngresoTest.kt` | nuevo | 71 |
| `android/nucleo/src/main/kotlin/cl/puertasneltume/cotizador/nucleo/api/Acciones.kt` | 371 | 382 |
| `android/nucleo/src/main/kotlin/cl/puertasneltume/cotizador/nucleo/api/ApiNeltume.kt` | 268 | 269 |
| `android/nucleo/src/main/kotlin/cl/puertasneltume/cotizador/nucleo/api/ClienteHttp.kt` | 308 | 310 |
| `android/nucleo/src/main/kotlin/cl/puertasneltume/cotizador/nucleo/reglas/Clientes.kt` | 91 | 156 |
| `android/nucleo/src/main/kotlin/cl/puertasneltume/cotizador/nucleo/reglas/DescripcionItem.kt` | nuevo | 56 |
| `android/nucleo/src/main/kotlin/cl/puertasneltume/cotizador/nucleo/reglas/DescuentoEscrito.kt` | nuevo | 33 |
| `android/nucleo/src/main/kotlin/cl/puertasneltume/cotizador/nucleo/reglas/Estado.kt` | 265 | 279 |
| `android/nucleo/src/main/kotlin/cl/puertasneltume/cotizador/nucleo/reglas/Fechas.kt` | 89 | 97 |
| `android/nucleo/src/main/kotlin/cl/puertasneltume/cotizador/nucleo/reglas/Formato.kt` | 255 | 273 |
| `android/nucleo/src/main/kotlin/cl/puertasneltume/cotizador/nucleo/reglas/Ganancia.kt` | nuevo | 54 |
| `android/nucleo/src/main/kotlin/cl/puertasneltume/cotizador/nucleo/reglas/Limites.kt` | 86 | 88 |
| `android/nucleo/src/main/kotlin/cl/puertasneltume/cotizador/nucleo/reglas/Numeracion.kt` | nuevo | 57 |
| `android/nucleo/src/main/kotlin/cl/puertasneltume/cotizador/nucleo/reglas/Precios.kt` | 120 | 132 |
| `android/nucleo/src/test/kotlin/cl/puertasneltume/cotizador/nucleo/EsquemaAccionTest.kt` | 145 | 175 |
| `android/nucleo/src/test/kotlin/cl/puertasneltume/cotizador/nucleo/VectoresTest.kt` | 321 | 403 |
| `android/scripts/e2e.sh` | 24 | 38 |
| `scripts/e2e-movil-pdf.ts` | nuevo | 61 |
| `src/app/actividad.tsx` | 72 | 64 |
| `src/app/ajustes/cuentas.ts` | 36 | 29 |
| `src/app/catalogo/page.tsx` | 35 | 31 |
| `src/app/catalogo/seccion-pedida.ts` | nuevo | 18 |
| `src/app/clientes/autocompletar-receptor.tsx` | 184 | 170 |
| `src/app/clientes/cliente-registro-api.ts` | 57 | 20 |
| `src/app/cotizacion-panel.tsx` | 1902 | 1855 |
| `src/app/descuento-item.tsx` | 198 | 176 |
| `src/app/dialogos-cotizacion.tsx` | 1072 | 1045 |
| `src/app/facturacion-operacion.tsx` | 334 | 326 |
| `src/app/formato.ts` | 340 | 365 |
| `src/app/historial.tsx` | 760 | 658 |
| `src/app/historial/fila-historial.module.css` | nuevo | 15 |
| `src/app/historial/fila-historial.tsx` | nuevo | 121 |
| `src/app/margenes.tsx` | 189 | 178 |
| `src/app/modelos-catalogo.tsx` | 311 | 311 |
| `src/app/pago-operacion.module.css` | nuevo | 21 |
| `src/app/pago-operacion.tsx` | nuevo | 68 |
| `src/app/panel-totales.tsx` | 257 | 251 |
| `src/app/receptor-facturacion.tsx` | 210 | 195 |
| `src/app/seguimiento-operacion.tsx` | 522 | 499 |
| `src/negocio/descripcion-item.ts` | nuevo | 63 |
| `src/negocio/descuento-cantidad.ts` | 109 | 117 |
| `src/negocio/descuento-item.ts` | nuevo | 33 |
| `src/negocio/facturacion.ts` | 98 | 208 |
| `src/negocio/flete.ts` | nuevo | 18 |
| `src/negocio/ganancia.ts` | nuevo | 17 |
| `src/negocio/numeracion.ts` | nuevo | 62 |
| `tests/catalogo-seccion-pedida.test.ts` | nuevo | 29 |
| `tests/historial-fase4.test.ts` | 229 | 230 |
| `tests/historial-ver-pdf.test.ts` | nuevo | 72 |
| `tests/mejoras-cotizador.test.ts` | 373 | 373 |
| `tests/movil.e2e.ts` | 428 | 436 |
| `tests/operacion.e2e.ts` | 236 | 242 |
| `tests/pago-operacion.test.ts` | nuevo | 43 |
| `tests/scripts-servidor.test.ts` | 600 | 600 |
| `tests/vectores-movil-datos.ts` | nuevo | 288 |
| `tests/vectores-movil.test.ts` | 420 | 342 |

## Para Alejandro

**1. Versión en los teléfonos (H1).** ¿Qué versión aparece en Ajustes (al pie) en los teléfonos de Paula y Paulette? ¿Y cuál publica el servidor? Se ve con sesión en `https://<servidor>/api/app/version` (`versionName` y `versionCode`). El APK de la raíz del repo es 1.0.0 (código 1), y la app no había cambiado desde entonces. Si los teléfonos muestran 1.0.0, la causa de lo que vio la encargada no era una versión vieja: era que el flete y «Modificar» estaban escondidos y que faltaba editar el nombre.

**2. Publicar esta versión.** Nota: esta paridad quedó integrada en `feat/despachos`, que se publica como una sola versión junto con Despachos; el comando vigente está en `INFORME_DESPACHOS.md` («Publicar la app»). El de abajo vale solo si se publicara esta rama sola. Si la publicada es 1.0.0 (código 1), el comando es el de abajo; si es otra, sube el código en uno. No hace falta `mínimo`: el servidor no cambió y la app anterior sigue funcionando.

```sh
sh android/scripts/publicar.sh 1.1.0 2 "Ahora la app hace lo mismo que la página: cambiar el nombre de un producto con «Editar detalles», convertir una puerta en producto especial, agregar flete con «Agregar flete» y modificar una cotización emitida con «Modificar» junto al total."
```

Antes de publicar hay que llevar esta rama a `main` (no hice push ni merge). La app no necesita un servidor nuevo, pero los cambios de la página («Ver PDF» en el historial, «Saldo completo» en pagos, «Modelos» solo para quien administra, el «−» en el ajuste) sí se ven recién al desplegar con `npm run deploy`, como siempre.

**3. Una rama que se cruzó.** Mientras trabajaba, otra sesión creó `feat/despachos` en este mismo checkout, a partir de esta rama, y commiteó ahí la base de Despachos (`1beb657`). Dos commits míos (`8fe0cd1` y `2e94c54`) quedaron encima, en `feat/despachos`. Los pasé a `feat/paridad-app-web` con cherry-pick (`821c39e`, `4f1fb2e`) y no toqué `feat/despachos`. Al integrar Despachos, esos dos cambios aparecerán ya aplicados.

**4. Next.js.** Al arrancar, `next dev` avisa que Next 16.4.3 tiene una vulnerabilidad de seguridad conocida y recomienda actualizar. No lo actualicé porque está fuera de este cambio, pero conviene revisarlo.

**5. Mensaje para la encargada de Neltume** (para copiar):

> Hola: revisamos todo lo que hace la página y ahora la aplicación hace lo mismo. Lo que nos comentaste quedó así:
> - **Cambiar el nombre de un producto:** debajo de cada producto hay un botón «Editar detalles». Ahí cambias la descripción que sale en la cotización, el modelo o la madera. Si una puerta lleva algo que no está en la lista (vidrio, otro espesor), toca «Convertir en producto especial» y después le cambias el nombre y el precio.
> - **Agregar flete:** arriba de la lista de productos está el botón «Agregar flete». Si la cotización ya está emitida, toca primero «Modificar».
> - **Modificar una cotización ya hecha:** abre la cotización y toca «Modificar», abajo junto al total. El primer cambio crea una versión nueva; cuando la emites, la anterior queda reemplazada y su PDF se guarda igual.
>
> Además ajustamos muchos detalles para que la app y la página digan y hagan lo mismo. Cuando la app avise que hay una versión nueva, toca «Actualizar».
