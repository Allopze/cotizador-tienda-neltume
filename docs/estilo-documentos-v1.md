# Estilo común de los documentos v1 (tienda ↔ fábrica)

**Estado:** acordado entre los agentes de los dos repositorios y aprobado por el usuario el 25-10-2026. La fábrica aplicó y desplegó la primera parte (fase F22, el lector tolerante, y F23, el restilo de sus cuatro PDF; su ADR-0025). El mismo día se amplió: la tabla, el plano con cotas, el bloque «Para fábrica» y las notas junto a los totales pasan a ser comunes (fase F25 de la fábrica; la tienda ya los tiene). En la tienda está implementado y mergeado en `main`, pendiente de desplegar. El 26-10-2026, con la aprobación del usuario en las dos aplicaciones, se quitaron los dibujos del catálogo de todos los documentos y se agregaron las imágenes de referencia del cliente en las observaciones, por ítem (sección 5; fase 28 de la fábrica, ADR-0025 D14). El 18-11-2026, a pedido de la fábrica, la nota de pedido y la orden de trabajo de la tienda dejaron de numerar sus filas: llevan una raya (sección 5). El 26-11-2026 la cotización de la tienda cambió su tabla y su desglose (sección 5): sin número por fila, con «+ IVA» bajo cada valor, la fila «Valores» y la nota de netos bajo la tabla; la nota de pedido y la orden de trabajo no cambiaron y la fábrica no lee la cotización (revisado el 26-11-2026). El 26-11-2026 la nota de pedido y la orden de trabajo de la fábrica también dejaron de numerar sus filas y llevan la raya `–` (sección 5); su cotización y su prueba de conexión siguen numerando. El 03-12-2026 la nota de pedido de la tienda para Panguipulli agregó en «Despacho» el bloque «Datos de quien recibe» (sección 5); las anclas de la sección 8 no cambian (revisado por la fábrica el 05-12-2026).

**Alcance:** el aspecto de los PDF que emite cada aplicación (cotización, nota de pedido, orden de trabajo y prueba de conexión). No cambia el contrato de la integración ([`integracion-fabrica.md`](integracion-fabrica.md)) ni qué datos lleva cada documento: cada aplicación conserva sus campos propios (sección 9).

**Fuente de verdad:** este archivo y [`estilo-documentos-tokens.json`](estilo-documentos-tokens.json), idénticos en los dos repositorios (en la fábrica, en `docs/contratos/`). Un cambio se acuerda en los dos repos antes de aplicarse; si altera algo de la sección 8, se avisa antes de publicarlo.

## 1. Hoja

- A4 vertical. Márgenes: 14 mm arriba, a la izquierda y a la derecha; 17 mm abajo (el pie).
- Tinta sobre fondo blanco. El único relleno es el fondo suave de las cajas (sección 6).

## 2. Colores

**Cada aplicación conserva sus colores.** El estándar fija los roles de color y dónde se usan; cada app los llena con su paleta (`colores.tienda` y `colores.fabrica` en el archivo de tokens). La paleta de la fábrica es la que usaba antes del estándar, confirmada por su repositorio.

| Rol | Uso | Tienda | Fábrica |
| --- | --- | --- | --- |
| `tinta` | Texto, filetes fuertes | `#1d2b24` | `#1d2920` |
| `gris` | Etiquetas, texto secundario, pie | `#58615a` | `#62645c` |
| `filete` | Líneas entre filas | `#dcddd3` | `#dddddd` |
| `fondoSuave` | Cajas («Para fábrica», «Para aceptar», avisos) | `#f2f3ec` | `#f2f3ec` |
| `acento` | Filete del encabezado, insignia de la fábrica, rótulo y marca de la prueba de conexión | verde `#2d4938` | terracota (raulí) `#9a4524` |
| `total` | La cifra grande del «Total» | verde `#2d4938` (el mismo acento) | tinta `#1d2920` (no lleva color) |
| `calido` | Ahorro por descuento especial (el texto del ítem y la línea «Ahorro desc. especiales») | pardo `#8a5a37` | terracota (raulí) `#9a4524` |
| `anulada` | Solo ANULADA: aviso y marca de agua | `#aa1e1e` | `#aa1e1e` |

## 3. Tipografía

| Fuente | Archivo | Uso |
| --- | --- | --- |
| Fraunces 500 | `fraunces-latin-500-normal.woff` | Tipo y número del documento, títulos, cifras grandes |
| Instrument Sans 400 | `instrument-sans-latin-400-normal.woff` | Texto, etiquetas, pie |
| Instrument Sans 600 | `instrument-sans-latin-600-normal.woff` | Énfasis, encabezado de tabla, valores del encabezado |
| JetBrains Mono 400 | `jetbrains-mono-latin-400-normal.woff` | Códigos que van solos en su campo |

- Los cuatro archivos son los mismos, byte a byte, en las dos aplicaciones (licencia SIL Open Font 1.1, `OFL`); el sha256 de cada uno está en el archivo de tokens y cada repositorio lo comprueba.
- Tamaños y colores por rol: sección `roles` del archivo de tokens (texto 9,2 pt; etiqueta 7,3 pt; tipo 11 pt; número 29 pt; título de bloque 15 pt; cifra del total 22 pt; pie 7,5 pt).
- **Sin ligaduras, sin separación silábica y sin interletrado** en los textos que lee la fábrica (sección 8) y, por uniformidad, en los demás. Con un interletrado grande pdfjs parte el texto por letras (en los PDF de Chromium, desde unos 0,12 em); en los PDF de la fábrica también ocurre con ligaduras.
- **Mono solo cuando el código es un campo propio** (el código del producto en la cotización, el código de la prueba de conexión y la columna de código de la fábrica; en la cotización, también la línea `+ IVA`, que va con ese código). En la nota de pedido y la orden de trabajo de la tienda el código va en la fuente del texto, en gris: es el ancla que lee la fábrica (sección 8) y no se parte en fragmentos.
- El encabezado de la tabla no se fuerza a mayúsculas.

## 4. Encabezado

- **Izquierda: solo el logo, el de cada aplicación** (imagen vectorial; el estándar fija dónde va, no cuál es: la tienda pone la caja NEL/TU/ME o el que se guarde en Ajustes; la fábrica, el suyo). Ningún texto a la izquierda a la altura del tipo y del número (en la nota de la tienda, que lee la fábrica, es el ancla 1 de la sección 8). Los datos de la empresa van en el pie (sección 6), no bajo el logo.
- **Derecha, en dos líneas:** el tipo del documento («Nota de pedido», «Cotización», «Orden de trabajo», «Prueba de conexión») en gris, y debajo su número como `N.º 577` en un solo fragmento. En una nota, la insignia `Fábrica Panguipulli` en el color de acento.
- **Debajo, en columnas con la etiqueta arriba y el valor abajo** (alineadas a la derecha): Fecha, Cotización, Válida hasta, Aprobada por, Emitida por… según el documento («Aprobada por» y «Emitida por» solo si el dato está a mano).
- Un filete de 0,7 pt en el color de acento cierra el encabezado.

## 5. Cuerpo

- **Bloques de partes** (Cliente, Obra, Despacho, Emisor, Destino): etiqueta pequeña, título en Fraunces 15 pt y, debajo, los datos como pares etiqueta (gris) y valor, en el rol `texto` (9,2 pt). En la cotización de la tienda, el bloque Obra lleva además la fila `Valores`: `Netos, + IVA 19 %`. En la nota de pedido de la tienda **para la fábrica de Panguipulli** (solo esa: no en la orden de trabajo, ni en las de Santiago u otras fábricas), el bloque Despacho lleva, justo después de `Dirección de despacho`, el rótulo `Datos de quien recibe` y tres pares: `Nombre`, `RUT` (`12.345.678-5`) y `Teléfono` (`+56 9 1234 5678`); en una nota anterior al bloque los tres dicen `No informado`. Siguen `Transporte`, `Destino` y `Entrega`. `RUT` y `Teléfono` quedan dos veces en la página (cliente y quien recibe): no son anclas y la fábrica no los lee (sección 8.3).
- **Tabla:** columnas `N.º` (gris), `Producto`, `Cant.`, los importes y el stock que lleve cada aplicación (sección 9) y `Listo` (nota y orden). Encabezado en Instrument Sans 600 de 7,3 pt, gris, con filete de tinta debajo (también el título de la columna `N.º`: no hereda el tamaño de los números de fila, que van en `texto`, 9,2 pt, en gris); filas con filete suave de 0,5 pt. Cantidad, unitario y total alineados a la derecha. Repetir el encabezado en las páginas siguientes es propio de cada aplicación (la tienda lo repite; la fábrica, hoy, no); si se repite, va en una sola línea. **Filas sin número en la nota de pedido y la orden de trabajo de las dos aplicaciones:** la primera columna no lleva título y cada fila lleva una raya `–` (en gris, rol `texto`) en lugar de su número, porque en la fábrica los maestros leían el número de fila, junto al producto, como la cantidad de puertas (pedido de la fábrica, 18-11-2026). La columna conserva su ancho, así que las anclas de la sección 8 no se mueven; el único número de la fila es la cantidad. La prueba de conexión de la tienda sigue numerando sus filas; la cotización de la tienda ya no (ver el bloque siguiente). La nota de pedido y la orden de trabajo de la fábrica hacen lo mismo desde el 26-11-2026; su cotización y la prueba de conexión siguen numerando.
- **Cotización de la tienda** (desde el 26-11-2026): la primera columna no lleva título y cada fila lleva un guion `-` (U+002D; gris, rol `texto`) en lugar de su número. Es a propósito distinto de la raya `–` (U+2013) de la nota y la orden: así se pidió para la cotización, que la fábrica no lee, y la raya de la nota no cambia. Los encabezados de los importes dicen `Precio unit. neto` y `Total neto`, y bajo cada unitario y cada total va `+ IVA` (JetBrains Mono de 6,8 pt, gris, en la línea del código del producto, sin agregar altura a la fila); la línea del flete también lo lleva. Sin precio (`Por definir`) no hay `+ IVA`. Con descuento especial, el precio original tachado va encima del vigente (solo en la cotización: la nota de pedido imprime el vigente, §8.2), y el `+ IVA`, debajo del vigente. Bajo la última fila, una nota gris de 8,2 pt: `Todos los valores indicados son netos y no incluyen IVA (19 %).`, con la tasa de Ajustes; va junto con el desglose, para que no quede sola al inicio de una página.
- **Celda de producto,** de arriba abajo: el título en Instrument Sans 600 de 9,6 pt; «Medida solicitada: …» en 600 de 8,2 pt (solo en la nota de pedido y la orden de trabajo); «Observación: …» en gris de 8,2 pt; y una línea de código en gris de 7,3 pt: en la tienda el código del producto solo (`MOL-O-3-A`, sin rango ni medidas), en mono en la cotización y en la fuente del texto en la nota y la orden de trabajo, donde es el ancla de la sección 8; en la fábrica, el código en mono (rol `codigoTabla`). La orden de trabajo de la fábrica agrega «Referencias del cliente» y «REVISAR: …».
- **Separadores entre productos** (solo la cotización): la persona puede intercalar un título, un espacio en blanco o una línea entre las filas, desde el detalle («+ Separador») o pidiéndolo en el chat. Ocupan el ancho de la tabla, sin guion, cantidad ni importes: el título en Fraunces 500 de 11 pt, verde, con 4,2 mm de aire encima y un filete verde de 0,7 pt debajo (no queda solo al pie de una página); el espacio, 10 mm en blanco sin filete; la línea, un filete verde de 0,8 pt 2,2 mm bajo la fila anterior. Los que van después del último producto quedan antes del flete. La nota de pedido y la orden de trabajo no los imprimen: su tabla es la que lee la fábrica (§8).
- **Medida pedida.** El título de una puerta o de un marco lleva la medida que pidió el cliente, no el rango del catálogo, que solo define el precio: «Molco Pino Oregon 0,83 m × 2,00 m», en metros con coma y hasta milímetros (`0,835`). Si la descripción del documento la escribió una persona, el título es ese texto; en la nota de pedido y la orden de trabajo la medida va aparte, en «Medida solicitada: 830 × 2000 mm» (puertas, en milímetros). El tipo de la medida, «(Hoja)» o «(Vano)», se guarda siempre, pero solo se imprime en la nota de pedido y en la orden de trabajo, y solo si la persona lo indicó; en la nota, «Medida solicitada: …» sale también con descripción automática cuando el tipo es explícito. La cotización de la tienda no imprime «Medida solicitada» ni nombra el tipo: el vano (el hueco del muro) confundía al cliente. Un registro anterior, sin la medida pedida, imprime la descripción del catálogo.
- **Sin dibujos del catálogo.** Ningún documento (cotización, nota de pedido, orden de trabajo ni prueba de conexión) lleva dibujos, planos, cotas ni el esquema genérico de puerta: el producto del catálogo puede ser solo la base del precio de un modelo especial y su dibujo haría creer que se entrega ese diseño. No hay columna `Plano` ni miniatura, y la celda de producto no deja sangría para ellos. Los 35 dibujos y `dibujos.json` siguen en los repositorios sin uso en los documentos nuevos (la tienda los usa solo para reimprimir tal cual los documentos emitidos antes).
- **Imágenes de referencia del cliente.** Solo las que la persona adjunta a un ítem (fotos, croquis, planos del cliente; en la tienda, las referencias del ítem, que viajan en el pedido como `references[].attachmentId`). Van **en las observaciones**, no en la tabla: en la cotización, en el bloque «Observaciones» después de los totales (que aparece aunque no haya texto de observaciones); en la nota y la orden de trabajo, dentro del recuadro «Observaciones» de «Para fábrica», después del texto. Se agrupan por ítem, en el orden de la tabla: cada grupo lleva una línea gris de 7,3 pt con el nombre del producto, `Ítem n · nombre del producto` en los documentos que numeran sus filas (n es el `N.º` de la fila) y solo el nombre en los documentos que no las numeran (la cotización de la tienda y la nota de pedido y la orden de trabajo de las dos apps); debajo, sus imágenes. El rótulo no lleva el código del producto: suelto en su línea, el lector de la fábrica lo tomaría por un ítem más (ancla 9). La tabla queda solo con texto y las anclas de la sección 8 no se mueven. Cada imagen conserva su proporción, mide como máximo 40 mm de alto y 58 mm de ancho, con 2 mm de separación y salto de línea cuando no caben; un grupo no se parte entre páginas, y con imágenes el bloque puede seguir en la página siguiente. Al imprimir, cada imagen se reduce a 1000 px de lado mayor en JPEG de calidad 80 (fondo blanco bajo la transparencia). Si las imágenes de un documento pasan de 4 MiB entre todas, se baja la calidad (hasta 50) y luego el lado mayor (hasta 320 px), hasta que quepan, para que el PDF quede en el tope del ancla 15. Si aun así no caben, el documento se emite igual y la aplicación deja un aviso en su registro. Los adjuntos PDF no se incrustan: se nombran en la celda del producto, en una línea gris `Referencias del cliente: a.pdf, b.pdf` sobre la línea de código. Sin imágenes no hay grupo ni hueco. Valores en `imagenesReferencia` del archivo de tokens.
- **Totales:** a la derecha, con `Neto` / `Subtotal` e `IVA` en `texto` (9,2 pt), y `Total` en Fraunces 12 pt junto a la cifra en Fraunces 22 pt, en el color del total, sobre un filete de tinta. El ahorro por descuento especial, en el color cálido; la línea del descuento general, en gris y tinta. En la cotización de la tienda, `Neto` cuando no hay descuento (`Subtotal` cuando lo hay, antes del descuento) e `IVA (19 %)`, con la tasa de Ajustes; la nota de pedido conserva `IVA 19 %`, porque sus etiquetas son anclas (sección 8.3).
- **Notas junto a los totales:** texto gris a la izquierda del bloque de totales, a su altura; su contenido es de cada aplicación.
- **Montos** `$1.234`, un solo fragmento. Un precio que aún no existe se imprime `Por definir`, nunca `$0`.

## 6. Cajas, pie y marcas de agua

- **Cajas** («Para fábrica», «Para aceptar»): fondo suave, título en Fraunces 14 pt; el campo para escribir a mano lleva borde de gris y fondo blanco.
- **«Para fábrica»** (nota y orden de trabajo): la caja con su título, la fila «Entrega comprometida» con el valor sobre una línea, «Observaciones» con el campo blanco y dos líneas de firma; los textos de la fila y del campo, en `texto` (9,2 pt). Las etiquetas de firma son de cada aplicación (tienda: «Aprobado por Neltume» y «Recibido por fábrica Panguipulli»; fábrica: «Aprobado por» y «Recibido por la fábrica»).
- **Pie de cada página** a 7,5 pt, Instrument Sans, gris: a la izquierda los datos de la empresa (nombre, RUT, dirección, teléfono, web y correo) y a la derecha `Página n de m` (también en la prueba de conexión). Si los datos no caben en una línea (con la dirección configurada), pasan a dos y `Página n de m` queda en la última. **Sin filete encima.** La línea base de la última línea del pie (la de `Página n de m`) queda a 6 mm (17 pt, con ±0,5 pt) del borde inferior de la hoja, medida con pdfjs desde el borde inferior; los datos de la empresa y `Página n de m` comparten esa línea base.
- **Marcas de agua** en diagonal (−28°), Instrument Sans 600 y muy tenues: `ANULADA` en `anulada` (opacidad 0,16) y `PRUEBA` en `acento` (0,09).

## 7. Formatos

| Dato | Formato |
| --- | --- |
| Número de documento | `N.º 577` (con `º`, U+00BA) |
| Fecha del encabezado | En palabras: `25 de octubre de 2026` |
| Fecha en tablas y campos («Entrega», vigencias) | `dd-mm-aaaa`. «Válida hasta» de la cotización es una vigencia aunque vaya en el encabezado: en el encabezado, en palabras va solo la fecha del documento |
| Fecha y hora (solo la prueba de conexión) | `dd-mm-aaaa hh:mm`, hora de Chile, en vez de la fecha en palabras |
| Monto | `$1.234` |
| Sin precio | `Por definir` |
| Nombre de descarga | `Neltume - {Tipo} N.º {n}[ {Fábrica}][ (anulada)].pdf`, p. ej. `Neltume - Nota de pedido N.º 577 Panguipulli.pdf`. La fábrica no lleva segmento de fábrica (es la fábrica) ni el sufijo « (anulada)» (en sus pedidos el término es «cancelada» y hoy no se usa); en las dos, `Content-Disposition` lleva además un `filename` ASCII de respaldo |
| Título del PDF | `{Tipo} N.º {n}[ · {Fábrica}] · Neltume`; sin segmento de fábrica en la fábrica. En su orden de trabajo, `n` es el número de la nota |

**Metadatos del PDF:** título común (arriba). Autor, creador y productor «Neltume.co» solo donde el generador lo permita: la fábrica sí; la tienda no, porque Chromium fija el creador y el productor (`Skia/PDF`) y no los deja cambiar. Es una brecha conocida; se cierra solo si la tienda incorpora una librería que reescriba los metadatos.

## 8. No cambiar sin avisar: anclas de lectura de la nota de pedido

La fábrica lee la **nota de pedido comercial** de la tienda con pdfjs, por fragmentos de texto y posiciones (respaldo manual, ADR-0008, y validación de lo que llega por la API). La **cotización** no se lee; la **orden de trabajo** solo se verifica (sección 8.4). Cualquier cambio de tipografía, tamaños, márgenes, columnas o textos que mueva algo de esta lista se avisa a la otra parte antes de publicarlo. En la tienda, las anclas se comprueban en `tests/pdf-estandar.test.ts` (sobre el PDF real) y los estilos que las sostienen (sin interletrado ni ligaduras, versión del estilo) en `tests/pdf.test.ts`.

### 8.1 Encabezado

1. **«Nota de pedido» y su número.** El fragmento `Nota de pedido` va seguido, dentro de los 3 fragmentos siguientes en el orden de lectura (de arriba abajo, de izquierda a derecha), de un fragmento propio `N.º n`. Nada de la columna izquierda debe quedar entre el tipo y el número: con el logo (imagen) a la izquierda y el bloque de tipo y número a la derecha, ningún texto lo interrumpe. Requisito del lector de la fábrica: a partir de su fase F22 acepta `N.º` y también `N°`; hasta que esa fase esté desplegada solo lee `N°`, por eso la tienda no publica `N.º` antes (sección 11).
2. **`Fábrica X`** (p. ej. `Fábrica Panguipulli`): fragmento exacto; la fábrica toma la **primera** coincidencia en el orden de lectura, así que ningún texto que empiece por `Fábrica ` va más arriba que la insignia. Una nota vigente no lleva el texto `ANULADA`.
3. **`Cotización` y `Despacho`:** fragmentos exactos; el valor va justo debajo (a ≤ 15 pt en x). La fábrica toma la **primera** coincidencia del documento: `Despacho` no se repite como título de un bloque más arriba.
4. **La fecha en palabras** va entera en un solo fragmento, y la primera que aparece sobre el encabezado de la tabla es la de la nota (no `Válida hasta`).

### 8.2 Tabla de ítems

5. **Encabezado de la tabla de la nota:** `Cant.`, `Precio fábrica` y `Total` (columna) en una sola línea, con la misma línea base. Si se repite en las páginas siguientes, también va en una sola línea con `Cant.` y `Precio fábrica` en la misma línea base. Requisito del lector de la fábrica: a partir de su F22 ignora toda línea que lleve `Cant.` al buscar descripción, cantidad y totales (hasta entonces, el `Total` de la columna de las páginas siguientes deja el total de la nota en `null`, que nadie usa).
6. **Cantidad:** un fragmento de solo dígitos cuya x de inicio queda a menos de 20 pt de la x de `Cant.` (la fábrica prevé ensanchar su tolerancia a 30 pt, pero no se depende de ello hasta que lo avise). Si ambas van alineadas a la derecha, el margen es estrecho: no se ensanchan las columnas. Requisito del lector de la fábrica (F22, sin desplegar): la cantidad queda a ≤ 120 pt sobre el código del ítem y por debajo del código del ítem anterior de la misma página; con descripciones largas la fila crece y la cantidad, que va al centro, se aleja (el límite anterior, 40 pt, lo superaba una descripción de unos 200 caracteres).
7. **Montos:** cada monto es un solo fragmento (`$159.485`, no `$` aparte). En la línea del ítem la fábrica lee al menos 2 montos: el primero es el unitario y el último el total. Con descuento especial, la nota imprime solo el importe vigente, sin el original tachado, en la línea de la cantidad; el descuento va en la celda del producto. Un pedido especial sin costo de fábrica lleva `Por definir` en los dos lugares.
8. **Misma línea base (±3 pt)** entre la cantidad y los montos del ítem, y entre la etiqueta `Total` y su cifra (la cifra grande en el color del total y la etiqueta de menor tamaño comparten línea base).
9. **Código del producto:** el código solo (`MOL-O-3-A`, sin «Referencia de catálogo:» ni medidas) en un solo fragmento, en la fuente del texto y en gris. Es el ancla del ítem y la fábrica busca el artículo por él: una línea sin código no se lee (los pedidos especiales llevan `Producto personalizado, fuera de catálogo`; hoy el respaldo manual de la fábrica los omite sin avisar; su F22 propone leerlos como «a pedido, revisar» o, como mínimo, avisar, y lo decide el usuario).
10. **Descripción:** la fábrica toma el fragmento más alto en la misma x que el código (±3 pt), dentro de 20 pt sobre la línea de la cantidad. Ahí no debe haber otro texto (por ejemplo, el código del ítem anterior más cerca de 20 pt). De una descripción de dos líneas se lee solo la primera; con filas muy altas el lector toma una línea intermedia, y no importa: la descripción de la nota no se usa (el pedido toma la del catálogo por el código).

### 8.3 Totales y despacho

11. **Etiquetas con el valor a la derecha:** `Neto`, `Total`, `Entrega comprometida`, `Dirección de despacho` y `Transporte`. El valor es **todo** lo que queda a la derecha de la etiqueta en esa línea (la fábrica une los fragmentos): nada más en esa línea (un `IVA` al lado de `Neto` rompería el monto). Montos `$1.234`; la entrega en `dd-mm-aaaa`, nunca en fecha larga. La entrega que lee la fábrica es la de `Entrega comprometida` en «Para fábrica»; la fila `Entrega` del bloque Despacho no es ancla, así que «Para fábrica» no se quita de la nota. Ninguna etiqueta de otro bloque (por ejemplo `Datos de quien recibe`, `Nombre`, `RUT`, `Teléfono`, `Destino`) repite una de estas cinco ni `Despacho`.

### 8.4 Orden de trabajo y límites

12. **Orden de trabajo:** no contiene un `$` seguido de un dígito y muestra el número del pedido. No lleva datos del cliente ni nombres del personal.
13. **Documento comercial:** muestra los dígitos del número de la nota.
14. **Texto de las anclas:** sin interletrado ni ligaduras (un interletrado grande hace que pdfjs parta el texto por letras).
15. **Archivo:** ≤ 5 MiB y ≤ 20 páginas.

## 9. Qué conserva cada aplicación

- **Las dos:** su logo, sus colores y sus precios. El estándar no toca ninguno de los tres: solo fija el aspecto y la estructura.
- **Tienda:** precios al cliente (de venta en la cotización, de fábrica en la nota) y sus columnas de importes (Precio unit. neto y Total neto en la cotización; Precio fábrica y Total en la nota); encabezado de la tabla repetido en cada página; condiciones de pago, validez y datos bancarios; caja «Para aceptar esta cotización»; casilla «Listo»; sus etiquetas de firma; logo personalizable desde Ajustes; descuentos por ítem y por cantidad.
- **Fábrica:** sus precios (su lista) y sus columnas de importes y de stock (Precio unit., En stock, Por fabricar, Total); sus campos de producción; la columna de código en mono, en vez del código bajo el título; las líneas Pagado/Saldo y Descuento con motivo bajo «Total» del pedido; «Referencias del cliente» y «REVISAR: …» en la orden de trabajo; sus etiquetas de firma; sus notas junto a los totales (flete, lista de precios, condición de pago, «Por fabricar»).

## 10. Documentos ya emitidos

- **Tienda:** guarda el HTML de cada documento emitido (`documentos_snapshot`). Un documento del estándar lleva `<meta name="neltume-estilo" content="1">`; uno sin la marca es anterior y se reimprime como se emitió, con sus fuentes (`newsreader.woff2` y `host-grotesk.woff2` se conservan por eso) y su pie de entonces.
- **Fábrica:** no guarda los PDF (ADR-0004): se generan al descargar desde datos congelados. Una cotización ya emitida que se descargue después del restilo sale con el estilo nuevo, con los mismos precios, texto y fecha.

## 11. Verificación

- Cada repositorio lleva una prueba de conformidad que imprime los documentos con datos inventados y los lee con pdfjs: fuentes del estándar (y sus sha256), márgenes, pie y las anclas de la sección 8.
- Los PDF de ejemplo para probar el lector de la fábrica se generan con datos inventados, nunca con datos reales.
- La tienda no despliega el cambio de `N°` a `N.º` antes de que el lector tolerante de la fábrica esté desplegado y probado con sus PDF.
