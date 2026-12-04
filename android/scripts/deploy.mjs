import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { copyFile, readdir, readFile, rename, rm, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { strToU8, zipSync } from 'fflate';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const carpetaAndroid = join(raiz, 'android');
const rutaApkRelease = join(carpetaAndroid, 'app/build/outputs/apk/release/app-release.apk');
const rutaMetadatosRelease = join(carpetaAndroid, 'app/build/outputs/apk/release/output-metadata.json');
const rutaApkLocal = join(raiz, 'Cotizador Neltume.apk');
const APPLICATION_ID = 'cl.puertasneltume.cotizador';
const JAVA_STUDIO = '/Applications/Android Studio.app/Contents/jbr/Contents/Home';

const PRUEBAS_PARIDAD = [
  'tests/vectores-movil.test.ts',
  'tests/esquema-movil.test.ts',
  'tests/textos-interfaz.test.ts',
  'tests/app-movil.test.ts',
];

const comillas = (texto) => `'${texto.replaceAll("'", "'\\''")}'`;

/** Incrementa una versión SemVer X.Y.Z según patch, minor o major. */
export function incrementarVersion(actual, tipo = 'patch') {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(actual ?? '').trim());
  if (!m) {
    throw new Error(
      `La versión publicada (${actual}) no tiene formato X.Y.Z; indica la nueva versión con --version <nombre>.`,
    );
  }
  const [mayor, menor, parche] = m.slice(1).map(Number);
  if (tipo === 'major') return `${mayor + 1}.0.0`;
  if (tipo === 'minor') return `${mayor}.${menor + 1}.0`;
  if (tipo === 'patch') return `${mayor}.${menor}.${parche + 1}`;
  throw new Error(`Tipo de incremento desconocido: ${tipo}.`);
}

function leerEnteroPositivo(valor, bandera) {
  if (!/^\d+$/.test(String(valor))) throw new Error(`${bandera} debe ser un entero positivo.`);
  const numero = Number(valor);
  if (!Number.isSafeInteger(numero) || numero < 1) throw new Error(`${bandera} debe ser un entero positivo.`);
  return numero;
}

/** Valida la forma y compatibilidad de las opciones antes de abrir SSH o compilar. */
export function validarOpcionesVersion({
  version,
  codigo,
  patch = false,
  minor = false,
  major = false,
  minimo,
  obligatoria = false,
  sinMinimo = false,
  notas,
} = {}) {
  const incrementos = [patch && 'patch', minor && 'minor', major && 'major'].filter(Boolean);
  if (incrementos.length > 1) throw new Error('Usa solo una opción entre --patch, --minor y --major.');
  if (version !== undefined && incrementos.length > 0)
    throw new Error('--version no se combina con --patch, --minor ni --major.');

  const modosMinimo = [
    minimo !== undefined && '--minimo',
    obligatoria && '--obligatoria',
    sinMinimo && '--sin-minimo',
  ].filter(Boolean);
  if (modosMinimo.length > 1) throw new Error(`${modosMinimo.join(' y ')} no van juntos.`);

  if (codigo !== undefined) leerEnteroPositivo(codigo, '--codigo');
  if (minimo !== undefined) leerEnteroPositivo(minimo, '--minimo');
  if (version !== undefined) {
    const versionName = String(version).trim();
    if (!versionName || versionName.length > 40)
      throw new Error('--version debe tener entre 1 y 40 caracteres.');
    if (/[\s/\\\x00-\x1f]/.test(versionName) || versionName.includes('..'))
      throw new Error('--version no puede contener espacios, barras ni caracteres de control.');
  }
  if (notas !== undefined && String(notas).trim().length > 2000)
    throw new Error('--notas no puede superar los 2000 caracteres.');
}

/**
 * Resuelve y valida la versión a publicar (versionCode, versionName, minimo y notas) a partir de las
 * banderas y de la versión actualmente publicada en el servidor.
 */
export function resolverVersion({
  actual = null,
  version,
  codigo,
  patch = false,
  minor = false,
  major = false,
  minimo,
  obligatoria = false,
  sinMinimo = false,
  notas,
} = {}) {
  validarOpcionesVersion({ version, codigo, patch, minor, major, minimo, obligatoria, sinMinimo, notas });
  const incrementos = [patch && 'patch', minor && 'minor', major && 'major'].filter(Boolean);

  const versionCode =
    codigo !== undefined ? leerEnteroPositivo(codigo, '--codigo') : actual ? actual.versionCode + 1 : 1;

  if (actual && versionCode <= actual.versionCode) {
    throw new Error(
      `El código (${versionCode}) debe ser mayor que el publicado actualmente (${actual.versionCode}, versión ${actual.versionName}).`,
    );
  }

  let versionName;
  if (version !== undefined) {
    versionName = String(version).trim();
  } else if (actual) {
    versionName = incrementarVersion(actual.versionName, incrementos[0] ?? 'patch');
  } else {
    versionName = '1.0.0';
  }

  if (actual && versionName === actual.versionName) {
    throw new Error(
      `La versión (${versionName}) debe ser distinta de la publicada actualmente (${actual.versionName}) para que la app muestre el aviso.`,
    );
  }

  let minimoResuelto;
  if (obligatoria) minimoResuelto = versionCode;
  else if (sinMinimo) minimoResuelto = undefined;
  else if (minimo !== undefined) {
    minimoResuelto = leerEnteroPositivo(minimo, '--minimo');
    if (minimoResuelto > versionCode)
      throw new Error(
        `--minimo (${minimoResuelto}) no puede ser mayor que el código de esta versión (${versionCode}).`,
      );
  } else if (actual?.minimo != null) {
    minimoResuelto = actual.minimo;
  }

  let notasLimpias;
  if (notas !== undefined) {
    notasLimpias = String(notas).trim();
    if (!notasLimpias) notasLimpias = undefined;
  }

  return {
    versionCode,
    versionName,
    ...(minimoResuelto !== undefined ? { minimo: minimoResuelto } : {}),
    ...(notasLimpias ? { notas: notasLimpias } : {}),
  };
}

/** Construye el JSON de version.json compatible con versionSchema de src/servidor/app-movil.ts. */
export function construirManifiestoVersion({ versionCode, versionName, sha256, notas, minimo, publicada }) {
  if (!Number.isInteger(versionCode) || versionCode < 1) throw new Error('versionCode inválido.');
  const nombre = String(versionName ?? '').trim();
  if (!nombre || nombre.length > 40) throw new Error('versionName inválido.');
  if (!/^[0-9a-f]{64}$/.test(sha256)) throw new Error('sha256 inválido.');
  const manifiesto = {
    versionCode,
    versionName: nombre,
    sha256,
    publicada: publicada ?? new Date().toISOString(),
  };
  if (notas) manifiesto.notas = notas;
  if (minimo !== undefined) manifiesto.minimo = minimo;
  return manifiesto;
}

/** Lee un archivo .properties simple (clave=valor o clave:valor, ignorando comentarios). */
export function leerPropiedades(texto) {
  const resultado = {};
  for (const lineaCruda of texto.split(/\r?\n/)) {
    const linea = lineaCruda.trim();
    if (!linea || linea.startsWith('#') || linea.startsWith('!')) continue;
    const indice = linea.search(/[=:]/);
    if (indice <= 0) continue;
    const clave = linea.slice(0, indice).trim();
    const valor = linea
      .slice(indice + 1)
      .trim()
      .replace(/\\([:=\\])/g, '$1');
    resultado[clave] = valor;
  }
  return resultado;
}

/** Revisa que la llave de firma del release esté configurada antes de compilar. */
export async function verificarConfiguracionFirma({
  gradleUserHome = process.env.GRADLE_USER_HOME || join(homedir(), '.gradle'),
  dirAndroid = carpetaAndroid,
} = {}) {
  const props = {};
  for (const archivo of [join(gradleUserHome, 'gradle.properties'), join(dirAndroid, 'gradle.properties')]) {
    if (!existsSync(archivo)) continue;
    Object.assign(props, leerPropiedades(await readFile(archivo, 'utf8')));
  }
  const rutaLlave = props['neltume.firma.archivo']?.trim();
  const clave = props['neltume.firma.clave']?.trim();
  if (!rutaLlave || !clave) {
    throw new Error(
      'Falta configurar la llave de firma del release (neltume.firma.archivo y neltume.firma.clave en ~/.gradle/gradle.properties). ' +
        'Si aún no existe, créala una sola vez con: sh android/scripts/crear-llave.sh',
    );
  }
  const rutaResuelta = rutaLlave.startsWith('~/')
    ? join(homedir(), rutaLlave.slice(2))
    : resolve(join(dirAndroid, 'app'), rutaLlave);
  if (!existsSync(rutaResuelta)) {
    throw new Error(
      `No existe la llave de firma indicada en neltume.firma.archivo: ${rutaResuelta}. ` +
        'Verifica ~/.gradle/gradle.properties o restaura el respaldo de ~/.neltume/cotizador.jks.',
    );
  }
  return { rutaLlave: rutaResuelta, alias: props['neltume.firma.alias']?.trim() || 'neltume' };
}

/** Compara versiones numéricas de carpetas de build-tools (p. ej. 36.0.0 < 37.0.0). */
function compararVersionDirectorio(a, b) {
  const pa = a.split(/[^0-9]+/).map((n) => Number(n) || 0);
  const pb = b.split(/[^0-9]+/).map((n) => Number(n) || 0);
  const largo = Math.max(pa.length, pb.length);
  for (let i = 0; i < largo; i++) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0);
  }
  return a.localeCompare(b);
}

/** Encuentra apksigner en el SDK de Android instalado localmente. */
export async function encontrarApksigner({
  androidHome = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT,
  dirAndroid = carpetaAndroid,
} = {}) {
  const candidatosSdk = [];
  if (androidHome) candidatosSdk.push(androidHome);
  const localProps = join(dirAndroid, 'local.properties');
  if (existsSync(localProps)) {
    const props = leerPropiedades(await readFile(localProps, 'utf8'));
    if (props['sdk.dir']) candidatosSdk.push(props['sdk.dir']);
  }
  candidatosSdk.push(join(homedir(), 'Library/Android/sdk'), join(homedir(), 'Android/Sdk'));

  const ejecutable = process.platform === 'win32' ? 'apksigner.bat' : 'apksigner';
  for (const sdk of [...new Set(candidatosSdk)]) {
    const buildTools = join(sdk, 'build-tools');
    if (!existsSync(buildTools)) continue;
    const versiones = (await readdir(buildTools, { withFileTypes: true }))
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort(compararVersionDirectorio)
      .reverse();
    for (const version of versiones) {
      const ruta = join(buildTools, version, ejecutable);
      if (existsSync(ruta)) return ruta;
    }
  }
  return null;
}

/**
 * Corre en el servidor por SSH: lee /app/data/app/version.json dentro del contenedor cotizador.
 * Si todavía no hay una versión publicada, sale con código 0 y salida vacía.
 */
export const scriptConsultarVersion = `
set -eu
destino="$1"
[ -f "$destino/compose.yaml" ] || { echo "No existe $destino/compose.yaml." >&2; exit 2; }
[ -n "$(cd "$destino" && docker compose ps --status running -q cotizador 2>/dev/null)" ] || {
  echo "El contenedor cotizador no está corriendo en $destino." >&2
  exit 3
}
cd "$destino"
docker compose exec -T cotizador sh -c 'if [ -f /app/data/app/version.json ]; then cat /app/data/app/version.json; fi'
`;

/**
 * Corre en el servidor por SSH: recibe un ZIP por stdin (neltume-cotizador.apk + version.json), verifica
 * su integridad, comprueba bajo lock que no haya una versión igual o más nueva, copia primero a archivos
 * temporales y los activa atómicamente en /app/data/app, verificando el resultado dentro del contenedor.
 */
export const scriptRemotoAndroid = `
set -eu
destino="$1"
sha_esperado="$2"
codigo_esperado="$3"
nombre_esperado="$4"

exec 9>/tmp/neltume-cotizador-android-deploy.lock
flock -n 9 || { echo "Ya hay otro despliegue de Android en curso." >&2; exit 4; }

[ -f "$destino/compose.yaml" ] || { echo "No existe $destino/compose.yaml." >&2; exit 2; }
[ -n "$(cd "$destino" && docker compose ps --status running -q cotizador 2>/dev/null)" ] || {
  echo "El contenedor cotizador no está corriendo en $destino." >&2
  exit 3
}

sha256_de() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | awk '{print $1}'
  else
    shasum -a 256 "$1" | awk '{print $1}'
  fi
}

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
cat > "$tmp/app.zip"
unzip -q "$tmp/app.zip" -d "$tmp/archivos"

apk="$tmp/archivos/neltume-cotizador.apk"
manifest="$tmp/archivos/version.json"
[ -s "$apk" ] && [ -s "$manifest" ] || { echo "Entrega incompleta: falta el APK o version.json." >&2; exit 5; }

sha_recibido="$(sha256_de "$apk")"
if [ "$sha_recibido" != "$sha_esperado" ]; then
  echo "El APK llegó corrupto: sha256 recibido $sha_recibido, esperado $sha_esperado." >&2
  exit 6
fi

chmod 644 "$apk" "$manifest"

cd "$destino"
if ! docker compose exec -T cotizador node -e '
  const fs = require("node:fs");
  const p = "/app/data/app/version.json";
  if (fs.existsSync(p)) {
    const v = JSON.parse(fs.readFileSync(p, "utf8"));
    if (Number(v.versionCode) >= Number(process.argv[1])) {
      console.error("Ya hay una versión igual o más nueva publicada: " + v.versionName + " (código " + v.versionCode + ").");
      process.exit(1);
    }
  }
' "$codigo_esperado"; then
  exit 10
fi

docker compose exec -T cotizador mkdir -p /app/data/app
# Primero a archivos temporales y luego mv (APK antes que version.json): la app nunca ve una versión sin su APK ni descarga uno a medio escribir.
if ! docker compose cp "$apk" cotizador:/app/data/app/neltume-cotizador.apk.tmp \
  || ! docker compose cp "$manifest" cotizador:/app/data/app/version.json.tmp; then
  docker compose exec -T cotizador rm -f /app/data/app/neltume-cotizador.apk.tmp /app/data/app/version.json.tmp 2>/dev/null || true
  echo "No se pudieron copiar los archivos al contenedor." >&2
  exit 7
fi

if ! docker compose exec -T cotizador sh -c '
  set -eu
  mv -f /app/data/app/neltume-cotizador.apk.tmp /app/data/app/neltume-cotizador.apk
  mv -f /app/data/app/version.json.tmp /app/data/app/version.json
'; then
  docker compose exec -T cotizador rm -f /app/data/app/neltume-cotizador.apk.tmp /app/data/app/version.json.tmp 2>/dev/null || true
  echo "No se pudo activar la versión nueva en /app/data/app." >&2
  exit 8
fi

if ! docker compose exec -T cotizador node -e '
  const fs = require("node:fs");
  const crypto = require("node:crypto");
  const [shaEsperado, codigoEsperado, nombreEsperado] = process.argv.slice(1);
  const v = JSON.parse(fs.readFileSync("/app/data/app/version.json", "utf8"));
  const sha = crypto.createHash("sha256").update(fs.readFileSync("/app/data/app/neltume-cotizador.apk")).digest("hex");
  if (sha !== shaEsperado || v.sha256 !== shaEsperado || v.versionCode !== Number(codigoEsperado) || v.versionName !== nombreEsperado) {
    console.error("Verificación final fallida en /app/data/app:", { sha, version: v });
    process.exit(1);
  }
' "$sha_esperado" "$codigo_esperado" "$nombre_esperado"; then
  echo "La verificación final en el contenedor falló." >&2
  exit 9
fi
`;

function entornoJava() {
  const env = { ...process.env };
  if (!env.JAVA_HOME && existsSync(JAVA_STUDIO)) env.JAVA_HOME = JAVA_STUDIO;
  return env;
}

function ejecutar(comando, argumentos, { cwd = raiz, env = process.env, capturar = false } = {}) {
  return new Promise((resolver, rechazar) => {
    const inicio = Date.now();
    const proceso = spawn(comando, argumentos, {
      cwd,
      env,
      shell: process.platform === 'win32',
      stdio: capturar ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    });
    let stdout = '';
    let stderr = '';
    if (capturar) {
      proceso.stdout.setEncoding('utf8');
      proceso.stderr.setEncoding('utf8');
      proceso.stdout.on('data', (d) => (stdout += d));
      proceso.stderr.on('data', (d) => (stderr += d));
    }
    proceso.on('error', rechazar);
    proceso.on('close', (codigo) =>
      resolver({ codigo: codigo ?? 1, stdout, stderr, ms: Date.now() - inicio }),
    );
  });
}

async function consultarVersionRemota(host, dir) {
  const comando = `sh -c ${comillas(scriptConsultarVersion)} consultar ${comillas(dir)}`;
  const res = await ejecutar('ssh', ['-o', 'BatchMode=yes', host, comando], { capturar: true });
  if (res.codigo !== 0) {
    const detalle = res.stderr.trim() || `código ${res.codigo}`;
    throw new Error(`No se pudo consultar la versión publicada en ${host}:${dir}: ${detalle}`);
  }
  const texto = res.stdout.trim();
  if (!texto) return null;
  let datos;
  try {
    datos = JSON.parse(texto);
  } catch {
    throw new Error(`El archivo /app/data/app/version.json en ${host}:${dir} no es JSON válido.`);
  }
  if (
    !Number.isInteger(datos?.versionCode) ||
    datos.versionCode < 1 ||
    typeof datos?.versionName !== 'string'
  ) {
    throw new Error(`El archivo /app/data/app/version.json en ${host}:${dir} tiene un formato inesperado.`);
  }
  return datos;
}

function publicarRemoto(host, dir, { apkBytes, manifiesto }) {
  const zip = zipSync(
    {
      'neltume-cotizador.apk': apkBytes,
      'version.json': strToU8(`${JSON.stringify(manifiesto, null, 2)}\n`),
    },
    // El APK ya está comprimido; nivel 0 evita recomprimir y acelera la subida.
    { level: 0 },
  );
  return new Promise((resolver, rechazar) => {
    const comando =
      `sh -c ${comillas(scriptRemotoAndroid)} publicar ` +
      `${comillas(dir)} ${comillas(manifiesto.sha256)} ${comillas(String(manifiesto.versionCode))} ${comillas(manifiesto.versionName)}`;
    const ssh = spawn('ssh', ['-o', 'BatchMode=yes', host, comando], {
      stdio: ['pipe', 'inherit', 'inherit'],
    });
    ssh.on('error', rechazar);
    ssh.on('close', (codigo) => {
      if (codigo === 0) resolver();
      else rechazar(new Error(`el servidor terminó con código ${codigo}.`));
    });
    ssh.stdin.on('error', () => {});
    ssh.stdin.end(zip);
  });
}

const gradlew = () => (process.platform === 'win32' ? 'gradlew.bat' : './gradlew');

async function verificarAndroid({ conE2e = false } = {}) {
  const env = entornoJava();
  const pasos = [
    {
      nombre: 'Paridad y contrato (Vitest)',
      comando: 'npx',
      argumentos: ['vitest', 'run', ...PRUEBAS_PARIDAD],
      cwd: raiz,
      env: process.env,
    },
    {
      nombre: 'Pruebas unitarias Android (Gradle)',
      comando: gradlew(),
      argumentos: [':nucleo:test', ':app:testDebugUnitTest', '--console=plain'],
      cwd: carpetaAndroid,
      env,
    },
    ...(conE2e
      ? [
          {
            nombre: 'E2E Android en dispositivo/emulador',
            comando: 'sh',
            argumentos: ['android/scripts/e2e.sh'],
            cwd: raiz,
            env,
          },
        ]
      : []),
  ];
  console.log(`\n▶ Verificando Android (${pasos.map((p) => p.nombre).join(' → ')})…`);
  for (const paso of pasos) {
    console.log(`\n▶ ${paso.nombre}…`);
    const res = await ejecutar(paso.comando, paso.argumentos, { cwd: paso.cwd, env: paso.env });
    if (res.codigo !== 0) {
      throw new Error(`${paso.nombre}: falló. No se publica; corrige el problema y vuelve a intentarlo.`);
    }
    console.log(`✔ ${paso.nombre} (${(res.ms / 1000).toFixed(1)} s)`);
  }
}

async function compilarYVerificarApk({ versionCode, versionName }) {
  const env = entornoJava();
  console.log(`\n▶ Compilando APK release firmado ${versionName} (código ${versionCode})…`);
  const compilacion = await ejecutar(
    gradlew(),
    [
      ':app:assembleRelease',
      `-Pneltume.version.codigo=${versionCode}`,
      `-Pneltume.version.nombre=${versionName}`,
      '--console=plain',
    ],
    { cwd: carpetaAndroid, env },
  );
  if (compilacion.codigo !== 0) throw new Error('Falló la compilación del APK release.');
  if (!existsSync(rutaApkRelease)) {
    throw new Error(
      'No se generó el APK firmado (app-release.apk). Revisa la llave de firma (neltume.firma.* en ~/.gradle/gradle.properties).',
    );
  }
  const infoApk = await stat(rutaApkRelease);
  if (!infoApk.isFile() || infoApk.size === 0) throw new Error('El APK generado está vacío.');

  if (existsSync(rutaMetadatosRelease)) {
    const metadatos = JSON.parse(await readFile(rutaMetadatosRelease, 'utf8'));
    const elemento = metadatos?.elements?.[0];
    if (
      metadatos?.applicationId !== APPLICATION_ID ||
      elemento?.outputFile !== 'app-release.apk' ||
      elemento?.versionCode !== versionCode ||
      elemento?.versionName !== versionName
    ) {
      throw new Error(
        `El APK compilado no coincide con la versión pedida: ` +
          `${metadatos?.applicationId} ${elemento?.outputFile} ${elemento?.versionName} (${elemento?.versionCode}).`,
      );
    }
  }

  const apksigner = await encontrarApksigner();
  if (apksigner) {
    const firma = await ejecutar(apksigner, ['verify', rutaApkRelease], { env, capturar: true });
    if (firma.codigo !== 0) {
      const detalle = firma.stderr.trim() || firma.stdout.trim() || `código ${firma.codigo}`;
      throw new Error(`El APK no pasó la verificación de firma (apksigner): ${detalle}`);
    }
  } else {
    console.warn(
      'Aviso: no se encontró apksigner en el SDK local; se omite la verificación criptográfica local.',
    );
  }

  const apkBytes = new Uint8Array(await readFile(rutaApkRelease));
  const sha256 = createHash('sha256').update(apkBytes).digest('hex');
  return { apkBytes, sha256, tamano: apkBytes.byteLength };
}

function formatearTamano(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

async function actualizarCopiaLocal() {
  const temporal = join(raiz, `.Cotizador Neltume.apk.${process.pid}.tmp`);
  try {
    await copyFile(rutaApkRelease, temporal);
    await rename(temporal, rutaApkLocal);
  } catch (error) {
    await rm(temporal, { force: true }).catch(() => {});
    throw error;
  }
}

async function principal() {
  const { values } = parseArgs({
    options: {
      ssh: { type: 'string' },
      dir: { type: 'string' },
      version: { type: 'string' },
      codigo: { type: 'string' },
      patch: { type: 'boolean' },
      minor: { type: 'boolean' },
      major: { type: 'boolean' },
      notas: { type: 'string', short: 'm' },
      minimo: { type: 'string' },
      obligatoria: { type: 'boolean' },
      'sin-minimo': { type: 'boolean' },
      'solo-apk': { type: 'boolean' },
      'solo-verificar': { type: 'boolean' },
      'sin-verificar': { type: 'boolean' },
      'con-e2e': { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  });

  if (values.help) {
    console.log(
      'Uso: npm run deploy:android -- [opciones]\n' +
        'Compila el APK firmado de Android, verifica pruebas/paridad y lo publica en el servidor\n' +
        '(/app/data/app/neltume-cotizador.apk y version.json). La app ofrece la actualización al abrirse.\n\n' +
        'Sin opciones, consulta la versión publicada en el servidor, sube el código en +1 e incrementa\n' +
        'el tercer número (p. ej. 1.1.0 → 1.1.1).\n\n' +
        'Opciones de versión:\n' +
        '  --patch                 Incrementa el parche (predeterminado: 1.1.0 → 1.1.1)\n' +
        '  --minor                 Incrementa la versión menor (1.1.0 → 1.2.0)\n' +
        '  --major                 Incrementa la versión mayor (1.1.0 → 2.0.0)\n' +
        '  --version <nombre>      Fija el nombre de versión (p. ej. 1.2.0)\n' +
        '  --codigo <N>            Fija el versionCode (debe ser mayor que el publicado)\n' +
        '  --notas, -m <texto>     Notas mostradas en el aviso de actualización de la app\n' +
        '  --minimo <N>            Versión mínima (código) permitida sin actualizar\n' +
        '  --obligatoria           Obliga a actualizar a todas las versiones anteriores (minimo = código)\n' +
        '  --sin-minimo            Quita la versión mínima heredada de la publicación anterior\n\n' +
        'Opciones de verificación y destino:\n' +
        '  --solo-verificar        Corre paridad (Vitest) y pruebas unitarias Android, sin compilar ni subir\n' +
        '  --sin-verificar         Omite las pruebas antes de compilar y publicar\n' +
        '  --con-e2e               Incluye las pruebas E2E en teléfono/emulador (android/scripts/e2e.sh)\n' +
        '  --solo-apk              Compila el APK firmado y actualiza "Cotizador Neltume.apk" sin subir\n' +
        '  --ssh <host> --dir <p>  Servidor SSH y ruta de instalación (predeterminado: chome:/srv/cotizador-neltume)\n',
    );
    return;
  }

  if (Boolean(values.ssh) !== Boolean(values.dir)) throw new Error('--ssh y --dir van juntos.');
  if (values.dir && !values.dir.startsWith('/')) throw new Error('--dir debe ser una ruta absoluta.');
  if (values['solo-verificar'] && values['sin-verificar'])
    throw new Error('--solo-verificar y --sin-verificar no van juntos.');

  if (values['solo-verificar']) {
    await verificarAndroid({ conE2e: values['con-e2e'] });
    console.log('\nVerificación de Android completa.');
    return;
  }

  const publicarEnServidor = Boolean(values.ssh) && !values['solo-apk'];
  const necesitaConsultar =
    publicarEnServidor ||
    (Boolean(values.ssh) && (values.version === undefined || values.codigo === undefined));

  // Valida opciones localmente antes de abrir SSH o compilar.
  validarOpcionesVersion({
    version: values.version,
    codigo: values.codigo,
    patch: values.patch,
    minor: values.minor,
    major: values.major,
    minimo: values.minimo,
    obligatoria: values.obligatoria,
    sinMinimo: values['sin-minimo'],
    notas: values.notas,
  });

  await verificarConfiguracionFirma();

  let actual = null;
  if (necesitaConsultar) {
    console.log(`▶ Consultando versión publicada en ${values.ssh}:${values.dir}…`);
    actual = await consultarVersionRemota(values.ssh, values.dir);
    if (actual) {
      console.log(
        `  Publicada actualmente: ${actual.versionName} (código ${actual.versionCode}` +
          `${actual.minimo ? `, mínimo ${actual.minimo}` : ''})`,
      );
    } else {
      console.log('  Sin versión publicada todavía en el servidor.');
    }
  }

  const objetivo = resolverVersion({
    actual,
    version: values.version,
    codigo: values.codigo,
    patch: values.patch,
    minor: values.minor,
    major: values.major,
    minimo: values.minimo,
    obligatoria: values.obligatoria,
    sinMinimo: values['sin-minimo'],
    notas: values.notas,
  });

  console.log(
    `  Nueva versión: ${objetivo.versionName} (código ${objetivo.versionCode}` +
      `${objetivo.minimo !== undefined ? `, mínimo ${objetivo.minimo}` : ''})`,
  );
  if (objetivo.notas) console.log(`  Notas: ${objetivo.notas}`);

  if (values['sin-verificar']) {
    console.warn(
      'Se omite la verificación (--sin-verificar): la app no pasó por las pruebas antes de compilar.',
    );
  } else {
    await verificarAndroid({ conE2e: values['con-e2e'] });
  }

  const { apkBytes, sha256, tamano } = await compilarYVerificarApk(objetivo);
  console.log(`✔ APK firmado verificado (${formatearTamano(tamano)} · sha256 ${sha256})`);

  const manifiesto = construirManifiestoVersion({ ...objetivo, sha256 });

  if (publicarEnServidor) {
    console.log(
      `\n▶ Publicando ${manifiesto.versionName} (código ${manifiesto.versionCode}) en ${values.ssh}:${values.dir}…`,
    );
    await publicarRemoto(values.ssh, values.dir, { apkBytes, manifiesto });
    await actualizarCopiaLocal();
    console.log(`\n✔ Publicada la versión ${manifiesto.versionName} (código ${manifiesto.versionCode}).`);
    console.log(`  Copia local para instalación inicial: ${relative(raiz, rutaApkLocal)}`);
    console.log('  La app ofrecerá la actualización automáticamente al abrirse.');
  } else {
    await actualizarCopiaLocal();
    console.log(
      `\n✔ APK listo en ${relative(raiz, rutaApkLocal)} (${manifiesto.versionName}, código ${manifiesto.versionCode}).`,
    );
    console.log(
      values['solo-apk']
        ? '  No se subió al servidor (--solo-apk).'
        : '  No se subió al servidor (sin --ssh).',
    );
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  principal().catch((error) => {
    console.error(`No se pudo publicar la app de Android: ${error.message}`);
    process.exitCode = 1;
  });
}
