'use client';
// Único punto de acceso HTTP de la interfaz: interpreta estados, cuerpos no JSON y fallas de red
// para que ninguna pantalla muestre "Unexpected token '<'" ni "Failed to fetch".

export class ErrorSolicitud extends Error {
  constructor(
    message: string,
    public status: number,
    public codigo?: string,
    /** Datos extra del servidor, p. ej. `{ id }` en `revision_abierta` o `{ vence }` en `cotizacion_vencida`. */
    public detalle?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ErrorSolicitud';
  }
}
/** La sesión venció: el aviso global ya se mostró; quien llama no debe pintar otro error. */
class ErrorSesion extends ErrorSolicitud {
  constructor() {
    super('Tu sesión expiró. Vuelve a ingresar.', 401, 'sesion');
    this.name = 'ErrorSesion';
  }
}
/** La espera se canceló a pedido de la persona (AbortController). */
export class ErrorCancelado extends ErrorSolicitud {
  constructor() {
    super('Se canceló la espera.', 0, 'cancelado');
    this.name = 'ErrorCancelado';
  }
}

export const MENSAJES = {
  red: 'Sin conexión con el cotizador. Revisa tu red e intenta nuevamente.',
  tiempo:
    'El asistente tardó demasiado en responder. Intenta de nuevo; si se repite, divide el pedido en partes.',
  conflicto:
    'Otra persona modificó esta cotización al mismo tiempo. Se cargó la versión actual; revísala e intenta nuevamente.',
  grande: 'El contenido es demasiado largo. Acórtalo e intenta nuevamente.',
  // 522/523/524: Cloudflare no llegó al servidor o este no respondió a tiempo (página HTML del proxy).
  lento:
    'El servidor tardó demasiado en responder. Tus datos guardados se conservan; espera un momento e intenta nuevamente.',
  servidor: (status: number) =>
    `El cotizador tuvo un problema (error ${status}). Tus datos guardados se conservan; intenta nuevamente en un momento.`,
  general: 'No se pudo completar la operación.',
  noEncontrado: 'No se encontró el documento solicitado.',
};

/** Pantallas desde las que se puede volver tras un vencimiento de sesión (`/login?desde=`), con su ruta. */
export const PANTALLAS_LOGIN = {
  cotizador: '/',
  historial: '/historial',
  catalogo: '/catalogo',
  clientes: '/clientes',
  ajustes: '/ajustes',
  ayuda: '/ayuda',
} as const;
export type PantallaLogin = keyof typeof PANTALLAS_LOGIN;

export const esPantallaLogin = (valor: unknown): valor is PantallaLogin =>
  typeof valor === 'string' && Object.hasOwn(PANTALLAS_LOGIN, valor);

/** La pantalla de la ruta actual, o null si no es una de las conocidas. */
export function pantallaDeRuta(ruta: string): PantallaLogin | null {
  const primera = `/${ruta.split('/').filter(Boolean)[0] ?? ''}`;
  const encontrada = Object.entries(PANTALLAS_LOGIN).find(([, r]) => r === primera);
  return encontrada ? (encontrada[0] as PantallaLogin) : null;
}

/** Login tras vencer la sesión: dice desde qué pantalla se llegó, para adaptar el aviso y volver a ella. */
export function urlSesionExpirada(ruta = window.location.pathname) {
  const desde = pantallaDeRuta(ruta);
  return `/login?motivo=sesion${desde ? `&desde=${desde}` : ''}`;
}

type Oyente = () => void;
const oyentesSesion = new Set<Oyente>();
let redirigido = false;
/** Suscribe un aviso no destructivo para cuando el servidor responde 401. */
export function alExpirarSesion(fn: Oyente) {
  oyentesSesion.add(fn);
  return () => void oyentesSesion.delete(fn);
}
function expirarSesion(): never {
  // Se avisa en cada 401 (el aviso se reemplaza, no se apila); sin oyentes se va al login una vez, con el
  // motivo para que el login explique por qué pide ingresar de nuevo.
  if (oyentesSesion.size) oyentesSesion.forEach((fn) => fn());
  else if (!redirigido && window.location.pathname !== '/login') {
    redirigido = true;
    window.location.replace(urlSesionExpirada());
  }
  throw new ErrorSesion();
}

const esAborto = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';

async function pedir(url: string, init?: RequestInit & { json?: unknown }) {
  const { json, ...resto } = init ?? {};
  const opciones: RequestInit =
    json === undefined
      ? resto
      : {
          method: 'POST',
          ...resto,
          headers: { 'Content-Type': 'application/json', ...resto.headers },
          body: JSON.stringify(json),
        };
  try {
    return await fetch(url, opciones);
  } catch (e) {
    if (esAborto(e)) throw new ErrorCancelado();
    // fetch solo rechaza con TypeError por red caída, DNS o CORS.
    throw new ErrorSolicitud(MENSAJES.red, 0, 'red');
  }
}

function mensajePorEstado(status: number, delServidor?: string, codigo?: string) {
  // Un 502/504 de un proxy trae HTML; los de la IA traen su código y un mensaje que dice qué hacer.
  if (codigo?.startsWith('ia_') && delServidor) return delServidor;
  if (status === 522 || status === 523 || status === 524) return MENSAJES.lento;
  if (status === 504 || status === 502) return status === 504 ? MENSAJES.tiempo : MENSAJES.servidor(status);
  if (delServidor) return delServidor;
  if (status === 409) return MENSAJES.conflicto;
  if (status === 413) return MENSAJES.grande;
  if (status === 404) return MENSAJES.noEncontrado;
  if (status >= 500) return MENSAJES.servidor(status);
  return MENSAJES.general;
}

/** fetch + JSON seguro. Lanza ErrorSolicitud (o ErrorSesion / ErrorCancelado). */
export async function pedirJSON<T>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const r = await pedir(url, init);
  if (r.status === 401 && window.location.pathname !== '/login') expirarSesion();
  let data: unknown = null;
  try {
    const texto = await r.text();
    data = texto ? JSON.parse(texto) : null;
  } catch (e) {
    if (esAborto(e)) throw new ErrorCancelado();
    data = null; // HTML de un proxy o de una página de error.
  }
  const cuerpo = (data && typeof data === 'object' ? data : {}) as {
    error?: unknown;
    codigo?: unknown;
    detalle?: unknown;
  };
  const error = typeof cuerpo.error === 'string' ? cuerpo.error : undefined;
  const codigo = typeof cuerpo.codigo === 'string' ? cuerpo.codigo : undefined;
  const detalle =
    cuerpo.detalle && typeof cuerpo.detalle === 'object'
      ? (cuerpo.detalle as Record<string, unknown>)
      : undefined;
  if (!r.ok) throw new ErrorSolicitud(mensajePorEstado(r.status, error, codigo), r.status, codigo, detalle);
  if (data === null) throw new ErrorSolicitud(MENSAJES.servidor(r.status), r.status, 'respuesta_invalida');
  return data as T;
}

/** El nombre de archivo de una cabecera `Content-Disposition`: `filename*` (UTF-8) si viene y, si no, `filename`. */
export function nombreDeDisposicion(cabecera: string | null) {
  if (!cabecera) return null;
  const utf8 = /filename\*=UTF-8''([^;\s]+)/i.exec(cabecera)?.[1];
  if (utf8)
    try {
      return decodeURIComponent(utf8);
    } catch {
      // Un `filename*` mal codificado: se cae a la versión simple.
    }
  return /filename="([^"]+)"/.exec(cabecera)?.[1] ?? null;
}

/** Descarga binaria autenticada (PDF, Excel) con el nombre que propone el servidor. */
export async function pedirArchivo(
  url: string,
  init?: RequestInit,
): Promise<{ blob: Blob; nombre: string | null }> {
  const r = await pedir(url, init);
  if (r.status === 401) expirarSesion();
  if (!r.ok) throw new ErrorSolicitud(mensajePorEstado(r.status), r.status);
  return { blob: await r.blob(), nombre: nombreDeDisposicion(r.headers.get('content-disposition')) };
}

/** Comprueba (HEAD, sin bajar el archivo) que un documento siga en el servidor; falso si responde 404. */
export async function documentoDisponible(url: string): Promise<boolean> {
  const r = await pedir(url, { method: 'HEAD', cache: 'no-store' });
  if (r.status === 401) expirarSesion();
  if (r.status === 404) return false;
  if (!r.ok) throw new ErrorSolicitud(mensajePorEstado(r.status), r.status);
  return true;
}

/** Entrega un archivo al navegador como descarga. */
export function guardarArchivo(blob: Blob, nombre: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Errores que no deben pintarse como aviso rojo (ya se informaron de otra forma). */
export const codigoDe = (e: unknown) => (e instanceof ErrorSolicitud ? e.codigo : undefined);
export const esSilencioso = (e: unknown) => e instanceof ErrorSesion || e instanceof ErrorCancelado;
export const mensajeDe = (e: unknown) =>
  e instanceof ErrorSolicitud ? e.message : e instanceof Error && e.message ? e.message : MENSAJES.general;

// Borrador del compositor: sobrevive a recargas y al vencimiento de la sesión.
const CLAVE_BORRADOR = 'neltume:borrador';
export interface Borrador {
  texto: string;
  id: string | null;
}
export function leerBorrador(): Borrador | null {
  try {
    const crudo = sessionStorage.getItem(CLAVE_BORRADOR);
    const b = crudo ? (JSON.parse(crudo) as Partial<Borrador>) : null;
    return b && typeof b.texto === 'string'
      ? { texto: b.texto, id: typeof b.id === 'string' ? b.id : null }
      : null;
  } catch {
    return null;
  }
}
// Cotización abierta en el cotizador, para reabrirla al volver desde otra pantalla de la app (historial,
// catálogo). El cotizador la borra en `pagehide`: una recarga o una pestaña nueva parten en blanco.
const CLAVE_ABIERTA = 'neltume:abierta';
export function recordarAbierta(id: string | null) {
  try {
    if (id) sessionStorage.setItem(CLAVE_ABIERTA, id);
    else sessionStorage.removeItem(CLAVE_ABIERTA);
  } catch {
    // Sin almacenamiento: al volver se parte en una cotización nueva.
  }
}
export function leerAbierta(): string | null {
  try {
    return sessionStorage.getItem(CLAVE_ABIERTA);
  } catch {
    return null;
  }
}

// Aviso del servidor para mostrar al abrir una cotización en el cotizador tras cambiar de pantalla (p. ej. «Duplicar»
// desde el historial recorta el descuento al máximo vigente): la pantalla que lo recibió se va antes de mostrarlo.
const CLAVE_AVISO_AL_ABRIR = 'neltume:aviso-al-abrir';
export function dejarAvisoAlAbrir(id: string, texto: string) {
  try {
    sessionStorage.setItem(CLAVE_AVISO_AL_ABRIR, JSON.stringify({ id, texto }));
  } catch {
    // Sin almacenamiento: el aviso queda en la actividad de la cotización.
  }
}
/** Devuelve (y borra) el aviso pendiente si es de esta cotización. */
export function tomarAvisoAlAbrir(id: string): string | null {
  try {
    const crudo = sessionStorage.getItem(CLAVE_AVISO_AL_ABRIR);
    if (!crudo) return null;
    sessionStorage.removeItem(CLAVE_AVISO_AL_ABRIR);
    const aviso = JSON.parse(crudo) as { id?: unknown; texto?: unknown };
    return aviso.id === id && typeof aviso.texto === 'string' ? aviso.texto : null;
  } catch {
    return null;
  }
}

/** `conCotizacion`: guarda también la cotización abierta aunque no haya texto (vencimiento de sesión). */
export function guardarBorrador(b: Borrador, conCotizacion = false) {
  try {
    if (b.texto.trim() || (conCotizacion && b.id)) sessionStorage.setItem(CLAVE_BORRADOR, JSON.stringify(b));
    else sessionStorage.removeItem(CLAVE_BORRADOR);
  } catch {
    // Almacenamiento bloqueado o lleno: el borrador solo vive en memoria.
  }
}
