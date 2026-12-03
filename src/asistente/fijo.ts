// Adaptador exclusivo de pruebas. No se selecciona desde la petición del navegador.
import type { LLM, ContextoLLM } from './llm';
import { clienteVacio, type SolicitudItem } from '../catalogo/tipos';
export class LLMFijo implements LLM {
  async interpretar(c: ContextoLLM) {
    // El índice es solo contexto: la lista completa de `actualizar_cotizacion` no lo lleva.
    const items: SolicitudItem[] = c.borrador.items.map((i) => {
      const item: Partial<typeof i> = structuredClone(i);
      delete item.indice;
      return item as SolicitudItem;
    });
    // Como la IA real: el número nuevo (y el actual, si lo dice) salen del mensaje.
    const numeroNuevo = c.mensaje.match(/\b(cotizaci[oó]n|nota)\b(?:\s+de\s+(panguipulli|santiago))?[^.\d]*?\b(?:a|al|ser|sea)\s+(?:la\s+|el\s+)?(\d{1,6})\b/i);
    if (numeroNuevo && /\b(?:n[uú]mero|debe ser|cambia)\b/i.test(c.mensaje))
      return {
        name: 'cambiar_numero',
        input: {
          documento: /^nota$/i.test(numeroNuevo[1]) ? 'nota' : 'cotizacion',
          fabrica: (numeroNuevo[2]?.toLowerCase() as 'panguipulli' | 'santiago' | undefined) ?? null,
          actual: null,
          numero: Number(numeroNuevo[3]),
        },
      };
    // «guarda este cliente»: el cliente de la cotización pasa a los clientes frecuentes.
    if (/\bguarda (?:a )?este cliente\b/i.test(c.mensaje))
      return { name: 'gestionar_cliente', input: { accion: 'registrar', desdeCotizacion: true } };
    // «emítela», «emite la cotización»: como la IA real, la acción sobre la cotización misma.
    if (/\bem[ií]te(?:la|\s+la\s+cotizaci[oó]n)\b/i.test(c.mensaje))
      return { name: 'gestionar_cotizacion', input: { accion: 'emitir' } };
    // «el cliente pagó $123.456 por transferencia» en una aprobada: como la IA real, el monto tal como está escrito.
    const pago = c.documentos?.estado === 'aprobada' ? c.mensaje.match(/\bpag[oó]\s+\$?\s*([\d.]+)(?:\s+por\s+(\p{L}+))?/iu) : null;
    if (pago)
      return {
        name: 'gestionar_operacion',
        input: { accion: 'registrar_pago', monto: Number(pago[1].replace(/\./g, '')), texto: pago[2] ?? null },
      };
    // «en el catálogo la Lican lenga de 80 a 85 por 2,00 véndela a 40.000 + iva»: un cambio del catálogo.
    const cambio = c.mensaje.match(
      /\ben el cat[aá]logo la (\p{L}+) (\p{L}+) de (\d+) a (\d+) por (\d+(?:,\d+)?) v[eé]ndela a ([\d.]+)/iu,
    );
    if (cambio)
      return {
        name: 'gestionar_catalogo',
        input: {
          accion: 'editar_producto',
          producto: {
            modelo: cambio[1].toUpperCase(),
            madera: cambio[2].toUpperCase(),
            ancho: Number(cambio[3]) / 100,
            alto: Number(cambio[5].replace(',', '.')),
          },
          venta: { valor: Number(cambio[6].replace(/\./g, '')), iva: 'neto' },
        },
      };
    // «agrega al catálogo la puerta Lican en lenga de 80 a 85 por 2,00, le cuesta 18.200 + iva y el precio de venta es
    // 36.400 + iva»: como la IA real, las cifras van tal como están escritas.
    const alta = c.mensaje.match(
      /\bal cat[aá]logo la puerta (\p{L}+) en (\p{L}+) de (\d+) a (\d+) por (\d+(?:,\d+)?).*?cuesta ([\d.]+)(?:.*?venta (?:es )?([\d.]+))?/iu,
    );
    if (alta) {
      const pesos = (t: string | undefined) => (t ? { valor: Number(t.replace(/\./g, '')), iva: 'neto' as const } : null);
      return {
        name: 'crear_producto',
        input: {
          modelo: alta[1].toUpperCase(),
          familia: 'PUERTA',
          madera: alta[2].toUpperCase(),
          tipo: null,
          medida: null,
          anchoMin: Number(alta[3]) / 100,
          anchoMax: Number(alta[4]) / 100,
          largo: Number(alta[5].replace(',', '.')),
          costo: pesos(alta[6]),
          venta: pesos(alta[7]),
          margen: null,
        },
      };
    }
    // «todo a Santiago», «las Coz Coz a Santiago y lo demás a Panguipulli»: cada ítem que el mensaje nombra.
    const reparto = [...c.mensaje.matchAll(/\b(todo|lo dem[aá]s|las? [\p{L} ]+?)\s+(?:van\s+)?a\s+(panguipulli|santiago)\b/giu)];
    if (reparto.length && c.borrador.items.length) {
      const asignaciones = new Map<number, 'panguipulli' | 'santiago'>();
      for (const [, quien, fabrica] of reparto) {
        const f = fabrica.toLowerCase() as 'panguipulli' | 'santiago';
        const nombre = quien.replace(/^las?\s+/i, '').toLowerCase();
        for (const item of c.borrador.items)
          if (/^(todo|lo dem[aá]s)$/.test(nombre) ? !asignaciones.has(item.indice) : item.modelo?.toLowerCase().includes(nombre))
            asignaciones.set(item.indice, f);
      }
      return {
        name: 'asignar_fabricas',
        input: {
          asignaciones: [...asignaciones].map(([indice, fabrica]) => ({
            indice,
            modelo: c.borrador.items[indice].modelo ?? '',
            fabrica,
          })),
        },
      };
    }
    if (c.modo === 'modificacion_anterior') {
      const cambio = c.mensaje.match(
        /\b(?:ahora(?:\s+debe\s+ser)?|pasa\s+a|cambia\s+a|sube\s+a)\s+(?:de\s+)?(\d{1,4})\b/i,
      );
      if (cambio && items.length === 1)
        return {
          name: 'modificar_cotizacion',
          input: { items: [{ indice: 0, cambios: { cantidad: Number(cambio[1]) } }] },
        };
      return { name: 'responder', input: { texto: '¿Qué cambio quieres hacer en la cotización?' } };
    }
    const inicial: SolicitudItem = {
      modelo: 'HUILO HUILO',
      madera: 'PINO OREGON',
      ancho: 0.8,
      alto: 2.1,
      medida: null,
      cantidad: 3,
    };
    const aprobada = c.mensaje.match(/se aprob[oó] la (\d+)/i);
    if (aprobada) return { name: 'aprobar_cotizacion', input: { numero: Number(aprobada[1]) } };
    // «añade una cocacola bien fría de 593ml por $1.490»: como la IA real, lo que no es carpintería va como ítem libre.
    const libre = c.mensaje.match(
      /\b(?:añade|agrega)(?:\s+a\s+la\s+cotizaci[oó]n)?\s+((?:un|una|\d+)\s+(\p{L}+)[^$]*?)(?:\s+por\s+\$\s*([\d.]+))?$/iu,
    );
    if (libre && !/\b(?:marcos?|puertas?)\b/i.test(c.mensaje)) {
      const [, fuente, nombre, monto] = libre;
      const cantidad = /^\d+/.exec(fuente)?.[0];
      return {
        name: 'modificar_cotizacion',
        input: {
          agregar: [
            {
              modelo: nombre,
              madera: null,
              ancho: null,
              alto: null,
              medida: null,
              cantidad: cantidad ? Number(cantidad) : 1,
              tipoMedida: null,
              descripcion: fuente.replace(/^(?:un|una|\d+)\s+/i, ''),
              fuente: monto ? `${fuente} por $${monto}` : fuente,
              ...(monto ? { precio: { valor: Number(monto.replace(/\./g, '')), iva: null } } : {}),
              libre: true,
            },
          ],
        },
      };
    }
    if (/agrega marcos/i.test(c.mensaje))
      items.push({
        modelo: 'MARCO',
        madera: /oregón/i.test(c.mensaje) ? 'PINO OREGON' : null,
        ancho: null,
        alto: null,
        medida: null,
        cantidad: null,
      });
    else if (c.mensaje === '3 de 2x4 de 2,1')
      items[items.length - 1] = {
        modelo: 'MARCO',
        madera: 'PINO OREGON',
        ancho: null,
        alto: 2.1,
        medida: '2x4',
        cantidad: 3,
      };
    else if (/Huilo Huilo en Mara de 83,5 x 236 medida vano/i.test(c.mensaje))
      // Caso de aceptación: la IA real convierte 83,5 × 236 cm a metros y reconoce «medida vano».
      return {
        name: 'actualizar_cotizacion',
        input: {
          items: [{ ...inicial, madera: 'MARA', ancho: 0.835, alto: 2.36, tipoMedida: 'vano' }],
          cliente: { ...clienteVacio(), nombre: 'Juan Pérez' },
        },
      };
    else if (/\bespecial\b/i.test(c.mensaje))
      // Una medida que no está en el catálogo: la IA real la registra igual y el servidor la deja pendiente.
      return {
        name: 'modificar_cotizacion',
        input: {
          agregar: [
            { ...inicial, ancho: 1.9, alto: 2.2, cantidad: 1, tipoMedida: 'hoja', fuente: c.mensaje },
          ],
        },
      };
    else if (/\bPillo\b/i.test(c.mensaje))
      // Como la IA real: un nombre dudoso se conserva tal cual; el servidor decide si pide confirmarlo.
      return {
        name: 'actualizar_cotizacion',
        input: {
          items: [{ ...inicial, modelo: 'Pillo' }],
          cliente: { ...clienteVacio(), nombre: 'Juan Pérez', comuna: 'Temuco' },
        },
      };
    else if (/Huilo Huilo/i.test(c.mensaje))
      return {
        name: 'actualizar_cotizacion',
        input: {
          items: [inicial],
          cliente: {
            ...clienteVacio(),
            nombre: /Mar[ií]a\s+Jos[eé]/i.test(c.mensaje) ? 'María José' : 'Juan Pérez',
            comuna: 'Temuco',
          },
        },
      };
    else return null;
    return { name: 'actualizar_cotizacion', input: { items, cliente: c.borrador.cliente } };
  }
}
