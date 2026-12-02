import type { Cliente } from '../catalogo/tipos';
import { normalizarRut } from './cliente';
import type { ClienteRegistrado } from './cliente-registro';

export type TipoDocumentoTributario = 'boleta' | 'factura';

export interface ReceptorFacturacion {
  razonSocial: string | null;
  rut: string | null;
  giro: string | null;
  direccion: string | null;
  comuna: string | null;
  correo: string | null;
}

/** Lo escrito en los campos del receptor: todo texto, vacío es «sin dato». */
export interface ReceptorEditable {
  razonSocial: string;
  rut: string;
  giro: string;
  direccion: string;
  comuna: string;
  correo: string;
}

/**
 * El receptor que se guarda: textos recortados (vacío es null) y el RUT normalizado («12.345.678-5») si es válido; si
 * no, tal como se escribió. La app de Android repite esta regla (reglas/Clientes.kt) y los vectores la comparan.
 */
export const receptorAGuardar = (e: ReceptorEditable): ReceptorFacturacion => ({
  razonSocial: e.razonSocial.trim() || null,
  rut: normalizarRut(e.rut) ?? (e.rut.trim() || null),
  giro: e.giro.trim() || null,
  direccion: e.direccion.trim() || null,
  comuna: e.comuna.trim() || null,
  correo: e.correo.trim() || null,
});

export const correoElectronicoValido = (texto: string) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(texto.trim());

/** Formato del RUT y del correo del receptor cuando tienen algo escrito (los demás campos no se validan aquí). */
export function validarReceptor(e: ReceptorEditable): { errorRut: string | null; errorCorreo: string | null } {
  const rut = e.rut.trim();
  const correo = e.correo.trim();
  return {
    errorRut: rut && !normalizarRut(rut) ? 'Revisa el RUT (ej. 76.543.210-3).' : null,
    errorCorreo: correo && !correoElectronicoValido(correo) ? 'Revisa el correo (ej. facturas@empresa.cl).' : null,
  };
}

const CAMPOS_RECEPTOR: (keyof ReceptorFacturacion)[] = ['razonSocial', 'rut', 'giro', 'direccion', 'comuna', 'correo'];

/** ¿Dicen lo mismo? Dos receptores sin contenido son iguales aunque uno sea null y el otro tenga campos vacíos. */
export function mismosReceptores(
  a: ReceptorFacturacion | null | undefined,
  b: ReceptorFacturacion | null | undefined,
): boolean {
  const hayA = receptorTieneContenido(a);
  const hayB = receptorTieneContenido(b);
  if (!hayA && !hayB) return true;
  if (!hayA || !hayB) return false;
  return CAMPOS_RECEPTOR.every((c) => (a?.[c] ?? null) === (b?.[c] ?? null));
}

/**
 * Combina los datos propios de la cotización con la ficha registrada encontrada por RUT.
 * Si la ficha tiene un receptor de facturación configurado, respeta sus campos y completa `correo` desde la ficha.
 * Si no tiene receptor específico, precarga desde los datos de la cotización (completados con la ficha) y `correo`.
 */
export function combinarReceptorConRegistro(
  clienteCotizacion: Partial<Pick<Cliente, 'nombre' | 'rut' | 'giro' | 'direccion' | 'comuna'>> | null | undefined,
  registro: ClienteRegistrado,
): ReceptorFacturacion {
  const regReceptor = registro.receptorFacturacion;
  if (receptorTieneContenido(regReceptor)) {
    return {
      razonSocial: regReceptor!.razonSocial ?? null,
      rut: regReceptor!.rut ?? null,
      giro: regReceptor!.giro ?? null,
      direccion: regReceptor!.direccion ?? null,
      comuna: regReceptor!.comuna ?? null,
      correo: regReceptor!.correo ?? registro.correo ?? null,
    };
  }
  return receptorDesdeCliente(
    {
      nombre: clienteCotizacion?.nombre ?? registro.nombre,
      rut: clienteCotizacion?.rut ?? registro.rut,
      giro: clienteCotizacion?.giro ?? registro.giro,
      direccion: clienteCotizacion?.direccion ?? registro.direccion,
      comuna: clienteCotizacion?.comuna ?? registro.comuna,
    },
    registro.correo ?? null,
  );
}

/** Una ficha sugerida (cliente frecuente) como receptor: su receptor propio si tiene, o sus datos de cliente. */
export function receptorDesdeSugerencia(c: {
  nombre?: string | null;
  rut?: string | null;
  giro?: string | null;
  direccion?: string | null;
  comuna?: string | null;
  correo?: string | null;
  receptorFacturacion?: Partial<ReceptorFacturacion> | null;
}): ReceptorFacturacion {
  const propio = c.receptorFacturacion;
  if (receptorTieneContenido(propio))
    return {
      razonSocial: propio!.razonSocial ?? null,
      rut: propio!.rut ?? null,
      giro: propio!.giro ?? null,
      direccion: propio!.direccion ?? null,
      comuna: propio!.comuna ?? null,
      correo: propio!.correo ?? c.correo ?? null,
    };
  return {
    razonSocial: c.nombre ?? null,
    rut: c.rut ?? null,
    giro: c.giro ?? null,
    direccion: c.direccion ?? null,
    comuna: c.comuna ?? null,
    correo: c.correo ?? null,
  };
}

export const receptorVacio = (): ReceptorFacturacion => ({
  razonSocial: null,
  rut: null,
  giro: null,
  direccion: null,
  comuna: null,
  correo: null,
});

/** Receptor precargado desde los datos del cliente de una cotización (y correo opcional). */
export const receptorDesdeCliente = (
  cliente: Pick<Cliente, 'nombre' | 'rut' | 'giro' | 'direccion' | 'comuna'>,
  correo: string | null = null,
): ReceptorFacturacion => ({
  razonSocial: cliente.nombre ?? null,
  rut: cliente.rut ?? null,
  giro: cliente.giro ?? null,
  direccion: cliente.direccion ?? null,
  comuna: cliente.comuna ?? null,
  correo: correo ?? null,
});

export function receptorTieneContenido(receptor: Partial<ReceptorFacturacion> | null | undefined): boolean {
  if (!receptor) return false;
  return Boolean(
    receptor.razonSocial?.trim() ||
      receptor.rut?.trim() ||
      receptor.giro?.trim() ||
      receptor.direccion?.trim() ||
      receptor.comuna?.trim() ||
      receptor.correo?.trim(),
  );
}

/**
 * Campos obligatorios faltantes para facturar cuando se elige Factura:
 * razón social, RUT válido (módulo 11), giro y dirección. Comuna y correo son opcionales.
 */
export function faltanDatosFactura(receptor: Partial<ReceptorFacturacion> | null | undefined): string[] {
  const faltantes: string[] = [];
  if (!receptor?.razonSocial?.trim()) faltantes.push('razón social');
  if (!receptor?.rut?.trim() || !normalizarRut(receptor.rut)) faltantes.push('RUT válido');
  if (!receptor?.giro?.trim()) faltantes.push('giro');
  if (!receptor?.direccion?.trim()) faltantes.push('dirección');
  return faltantes;
}

export const receptorValidoParaFactura = (receptor: Partial<ReceptorFacturacion> | null | undefined) =>
  faltanDatosFactura(receptor).length === 0;

/** Texto plano (una línea por campo) listo para copiar y pegar en el facturador externo. */
export function textoCopiarFactura(receptor: Partial<ReceptorFacturacion> | null | undefined): string {
  if (!receptor) return '';
  const filas: [string, string | null | undefined][] = [
    ['Razón social', receptor.razonSocial],
    ['RUT', receptor.rut ? (normalizarRut(receptor.rut) ?? receptor.rut) : null],
    ['Giro', receptor.giro],
    ['Dirección', receptor.direccion],
    ['Comuna', receptor.comuna],
    ['Correo', receptor.correo],
  ];
  return filas
    .filter(([, valor]) => !!valor?.trim())
    .map(([etiqueta, valor]) => `${etiqueta}: ${valor!.trim()}`)
    .join('\n');
}

/** Etiqueta breve de intención de documento y receptor para mostrar en estados y listados. */
export function etiquetaDocumentoFacturacion(facturacion?: {
  estado?: 'pendiente' | 'facturada';
  documento?: TipoDocumentoTributario | null;
  tipo?: TipoDocumentoTributario | null;
  receptor?: Pick<ReceptorFacturacion, 'razonSocial' | 'rut'> | null;
}): string | null {
  const doc = facturacion?.documento ?? facturacion?.tipo ?? null;
  if (!doc) return null;
  if (doc === 'boleta') return 'Boleta';
  const r = facturacion?.receptor;
  if (r?.razonSocial) return `Factura a ${r.razonSocial}${r.rut ? ` (${r.rut})` : ''}`;
  return facturacion?.estado === 'facturada' ? 'Factura' : 'Factura (faltan datos del receptor)';
}
