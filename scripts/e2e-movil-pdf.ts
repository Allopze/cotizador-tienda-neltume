// Última comprobación de la E2E de Android (android/scripts/e2e.sh): por la API del servidor de pruebas, la revisión
// que la app emitió tiene `origen`, la original quedó «reemplazada» y el PDF de la revisión trae el nombre editado del
// producto y la línea de flete. Los textos esperados son los que escribe ParidadAppWebTest.kt.
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

const BASE = process.env.NELTUME_MOVIL_URL ?? 'http://127.0.0.1:3102';
const NOMBRE = 'Castaya vidriada E2E';
const FLETE = 'Flete a Temuco E2E';

interface Resumen {
  id: string;
  numero: number | null;
  estado: string;
  origen?: number | null;
  reemplazadaPor?: number | null;
  pdf?: string | null;
}

function falla(mensaje: string): never {
  console.error(`✗ ${mensaje}`);
  process.exit(1);
}

async function textoPdf(bytes: Uint8Array) {
  const task = getDocument({ data: bytes, useSystemFonts: true });
  const doc = await task.promise;
  let texto = '';
  for (let p = 1; p <= doc.numPages; p++) {
    const c = await (await doc.getPage(p)).getTextContent();
    texto += c.items.map((i) => ('str' in i ? i.str : '')).join(' ');
  }
  await task.destroy();
  return texto.replace(/\s+/g, ' ');
}

const ingreso = await fetch(`${BASE}/api/auth/sign-in/email`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', origin: BASE },
  body: JSON.stringify({ email: 'admin@neltume.test', password: 'clave-e2e-segura-2026' }),
});
if (!ingreso.ok) falla(`no se pudo ingresar al servidor de pruebas (${ingreso.status})`);
const cookie = ingreso.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
const obtener = (ruta: string) => fetch(`${BASE}${ruta}`, { headers: { cookie } });

const listado = (await (await obtener('/api/accion?porPagina=100')).json()) as { cotizaciones: Resumen[] };
const revision = listado.cotizaciones.find((c) => c.estado === 'emitida' && c.origen != null);
if (!revision) falla('no hay una revisión emitida con origen');
const original = listado.cotizaciones.find((c) => c.numero === revision.origen);
if (original?.estado !== 'reemplazada') falla(`la N° ${revision.origen} no quedó reemplazada (estado ${original?.estado})`);
if (original.reemplazadaPor !== revision.numero) falla(`la N° ${original.numero} no apunta a la revisión N° ${revision.numero}`);
if (!revision.pdf) falla(`la revisión N° ${revision.numero} no tiene PDF`);

const pdf = await obtener(`/api/documento/${encodeURIComponent(revision.pdf)}`);
if (!pdf.ok) falla(`no se pudo descargar ${revision.pdf} (${pdf.status})`);
const texto = await textoPdf(new Uint8Array(await pdf.arrayBuffer()));
if (!texto.includes(NOMBRE)) falla(`el PDF de la N° ${revision.numero} no trae el nombre editado «${NOMBRE}»`);
if (!texto.includes(FLETE)) falla(`el PDF de la N° ${revision.numero} no trae la línea de flete «${FLETE}»`);
console.log(
  `✓ Revisión N° ${revision.numero} (origen N° ${revision.origen}) emitida; la N° ${original.numero} quedó reemplazada; ` +
    `el PDF trae «${NOMBRE}» y «${FLETE}».`,
);
