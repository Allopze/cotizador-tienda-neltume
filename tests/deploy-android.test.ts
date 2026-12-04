import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { afterEach, describe, expect, it } from 'vitest';
import { ARCHIVO_APK, leerVersionApp } from '../src/servidor/app-movil';

// @ts-expect-error: módulo JavaScript sin tipos; importarlo no despliega (solo corre al ejecutarlo).
const deployAndroid = (await import('../android/scripts/deploy.mjs')) as {
  incrementarVersion: (actual: string, tipo?: string) => string;
  resolverVersion: (opciones?: Record<string, unknown>) => {
    versionCode: number;
    versionName: string;
    minimo?: number;
    notas?: string;
  };
  construirManifiestoVersion: (datos: {
    versionCode: number;
    versionName: string;
    sha256: string;
    notas?: string;
    minimo?: number;
    publicada?: string;
  }) => Record<string, unknown>;
  leerPropiedades: (texto: string) => Record<string, string>;
  verificarConfiguracionFirma: (opciones: {
    gradleUserHome: string;
    dirAndroid: string;
  }) => Promise<{ rutaLlave: string; alias: string }>;
  encontrarApksigner: (opciones: { androidHome?: string; dirAndroid: string }) => Promise<string | null>;
  scriptConsultarVersion: string;
  scriptRemotoAndroid: string;
};

const raiz = process.cwd();
const SHELL = existsSync('/bin/dash') ? '/bin/dash' : '/bin/sh';
let directorio: string | undefined;

afterEach(async () => {
  if (directorio) await rm(directorio, { recursive: true, force: true });
  directorio = undefined;
});

function escribir(ruta: string, contenido: string | Uint8Array, ejecutable = false) {
  mkdirSync(dirname(ruta), { recursive: true });
  writeFileSync(ruta, contenido);
  if (ejecutable) chmodSync(ruta, 0o755);
}

describe('deploy:android — cálculo de versiones y manifiesto', () => {
  it('incrementa SemVer según patch, minor o major', () => {
    expect(deployAndroid.incrementarVersion('1.1.0')).toBe('1.1.1');
    expect(deployAndroid.incrementarVersion('1.1.0', 'patch')).toBe('1.1.1');
    expect(deployAndroid.incrementarVersion('1.1.0', 'minor')).toBe('1.2.0');
    expect(deployAndroid.incrementarVersion('1.1.0', 'major')).toBe('2.0.0');
    expect(deployAndroid.incrementarVersion('1.9.12', 'minor')).toBe('1.10.0');
    expect(() => deployAndroid.incrementarVersion('1.0-beta')).toThrow(/--version/);
  });

  it('calcula la primera versión cuando el servidor no tiene ninguna publicada', () => {
    expect(deployAndroid.resolverVersion({ actual: null })).toEqual({ versionCode: 1, versionName: '1.0.0' });
    expect(
      deployAndroid.resolverVersion({
        actual: null,
        version: '1.2.0',
        codigo: '4',
        notas: '  Primera entrega  ',
        obligatoria: true,
      }),
    ).toEqual({
      versionCode: 4,
      versionName: '1.2.0',
      minimo: 4,
      notas: 'Primera entrega',
    });
  });

  it('sube versión y código a partir de la publicada y conserva el mínimo salvo cambio explícito', () => {
    const actual = { versionCode: 2, versionName: '1.1.0', minimo: 2 };
    expect(deployAndroid.resolverVersion({ actual })).toEqual({
      versionCode: 3,
      versionName: '1.1.1',
      minimo: 2,
    });
    expect(deployAndroid.resolverVersion({ actual, minor: true, notas: 'Chat inmediato' })).toEqual({
      versionCode: 3,
      versionName: '1.2.0',
      minimo: 2,
      notas: 'Chat inmediato',
    });
    expect(deployAndroid.resolverVersion({ actual, major: true, obligatoria: true })).toEqual({
      versionCode: 3,
      versionName: '2.0.0',
      minimo: 3,
    });
    expect(deployAndroid.resolverVersion({ actual, sinMinimo: true })).toEqual({
      versionCode: 3,
      versionName: '1.1.1',
    });
    expect(deployAndroid.resolverVersion({ actual, version: '1.2.0', minimo: '3' })).toEqual({
      versionCode: 3,
      versionName: '1.2.0',
      minimo: 3,
    });
  });

  it('rechaza códigos repetidos, versiones repetidas y banderas incompatibles', () => {
    const actual = { versionCode: 2, versionName: '1.1.0' };
    expect(() => deployAndroid.resolverVersion({ actual, codigo: '2' })).toThrow(/debe ser mayor/);
    expect(() => deployAndroid.resolverVersion({ actual, codigo: '1' })).toThrow(/debe ser mayor/);
    expect(() => deployAndroid.resolverVersion({ actual, version: '1.1.0' })).toThrow(/debe ser distinta/);
    expect(() => deployAndroid.resolverVersion({ actual, minimo: '9' })).toThrow(/no puede ser mayor/);
    expect(() => deployAndroid.resolverVersion({ actual, minor: true, major: true })).toThrow(
      /solo una opción/,
    );
    expect(() => deployAndroid.resolverVersion({ actual, version: '1.2.0', minor: true })).toThrow(
      /no se combina/,
    );
    expect(() => deployAndroid.resolverVersion({ actual, minimo: '2', obligatoria: true })).toThrow(
      /no van juntos/,
    );
    expect(() => deployAndroid.resolverVersion({ actual, obligatoria: true, sinMinimo: true })).toThrow(
      /no van juntos/,
    );
    expect(() => deployAndroid.resolverVersion({ actual, version: '../mal' })).toThrow(/espacios, barras/);
    expect(() => deployAndroid.resolverVersion({ actual, notas: 'a'.repeat(2001) })).toThrow(/2000/);
  });

  it('genera un version.json aceptado por leerVersionApp (src/servidor/app-movil.ts)', async () => {
    directorio = await mkdtemp(join(tmpdir(), 'neltume-deploy-android-'));
    const anterior = process.env.NELTUME_DATA_DIR;
    process.env.NELTUME_DATA_DIR = directorio;
    try {
      const apk = Buffer.from('apk-de-prueba-firmado');
      const sha256 = createHash('sha256').update(apk).digest('hex');
      const manifiesto = deployAndroid.construirManifiestoVersion({
        versionCode: 3,
        versionName: '1.2.0',
        sha256,
        notas: 'Mejoras de chat y Excel',
        minimo: 2,
        publicada: '2026-12-04T15:30:00.000Z',
      });
      escribir(join(directorio, 'app', ARCHIVO_APK), apk);
      escribir(join(directorio, 'app', 'version.json'), JSON.stringify(manifiesto, null, 2));

      expect(await leerVersionApp()).toEqual({
        versionCode: 3,
        versionName: '1.2.0',
        sha256,
        notas: 'Mejoras de chat y Excel',
        minimo: 2,
        publicada: '2026-12-04T15:30:00.000Z',
        tamano: apk.byteLength,
      });
    } finally {
      if (anterior === undefined) delete process.env.NELTUME_DATA_DIR;
      else process.env.NELTUME_DATA_DIR = anterior;
    }
  });
});

describe('deploy:android — configuración local de firma y SDK', () => {
  it('valida neltume.firma.* y la existencia de la llave', async () => {
    directorio = await mkdtemp(join(tmpdir(), 'neltume-firma-'));
    const gradleHome = join(directorio, 'gradle');
    const dirAndroid = join(directorio, 'android');
    const llave = join(directorio, 'cotizador.jks');
    mkdirSync(dirAndroid, { recursive: true });

    await expect(
      deployAndroid.verificarConfiguracionFirma({ gradleUserHome: gradleHome, dirAndroid }),
    ).rejects.toThrow(/crear-llave\.sh/);

    escribir(
      join(gradleHome, 'gradle.properties'),
      `# Comentario\nneltume.firma.archivo=${llave}\nneltume.firma.clave=secreto\nneltume.firma.alias=neltume\n`,
    );
    await expect(
      deployAndroid.verificarConfiguracionFirma({ gradleUserHome: gradleHome, dirAndroid }),
    ).rejects.toThrow(/No existe la llave/);

    escribir(llave, 'jks');
    expect(
      await deployAndroid.verificarConfiguracionFirma({ gradleUserHome: gradleHome, dirAndroid }),
    ).toEqual({
      rutaLlave: llave,
      alias: 'neltume',
    });
  });

  it('elige el apksigner de la versión más nueva de build-tools', async () => {
    directorio = await mkdtemp(join(tmpdir(), 'neltume-sdk-'));
    const sdk = join(directorio, 'sdk');
    const dirAndroid = join(directorio, 'android');
    mkdirSync(dirAndroid, { recursive: true });
    escribir(join(sdk, 'build-tools/9.0.0/apksigner'), '#!/bin/sh\n', true);
    escribir(join(sdk, 'build-tools/36.0.0/apksigner'), '#!/bin/sh\n', true);
    escribir(join(sdk, 'build-tools/37.0.0/apksigner'), '#!/bin/sh\n', true);

    expect(await deployAndroid.encontrarApksigner({ androidHome: sdk, dirAndroid })).toBe(
      join(sdk, 'build-tools/37.0.0/apksigner'),
    );
  });
});

describe('deploy:android — scripts remotos SSH (con docker falso)', () => {
  /** Simula el servidor remoto y el volumen /app/data del contenedor cotizador. */
  async function prepararServidor(versionInicial?: Record<string, unknown>) {
    directorio = await mkdtemp(join(tmpdir(), 'neltume-android-srv-'));
    const bin = join(directorio, 'bin');
    const destino = join(directorio, 'srv', 'cotizador-neltume');
    const contenedorData = join(directorio, 'contenedor-data');
    const log = join(directorio, 'docker.log');
    escribir(join(destino, 'compose.yaml'), 'services:\n  cotizador: {}\n');
    mkdirSync(contenedorData, { recursive: true });
    if (versionInicial) {
      escribir(join(contenedorData, 'app/version.json'), JSON.stringify(versionInicial));
      escribir(join(contenedorData, 'app/neltume-cotizador.apk'), 'apk-anterior');
    }
    writeFileSync(log, '');

    // docker falso que redirige /app/data hacia FALSO_DATA y ejecuta sh/node reales para probar integridad y atomicidad.
    const dockerFalso = `#!/bin/sh
set -eu
echo "$*" >> "$FALSO_LOG"
case "$*" in
  "compose ps --status running -q cotizador")
    [ "\${FALSO_CORRIENDO:-1}" = 1 ] && echo abc123
    exit 0
    ;;
  "compose exec -T cotizador mkdir -p /app/data/app")
    mkdir -p "$FALSO_DATA/app"
    exit 0
    ;;
  "compose exec -T cotizador rm -f "*)
    rm -f "$FALSO_DATA/app/neltume-cotizador.apk.tmp" "$FALSO_DATA/app/version.json.tmp"
    exit 0
    ;;
  "compose exec -T cotizador sh -c "*)
    shift 6
    script="$(printf '%s' "$1" | sed "s|/app/data|$FALSO_DATA|g")"
    sh -c "$script"
    exit $?
    ;;
  "compose exec -T cotizador node -e "*)
    shift 6
    codigo_js="$(printf '%s' "$1" | sed "s|/app/data|$FALSO_DATA|g")"
    shift
    node -e "$codigo_js" "$@"
    exit $?
    ;;
  "compose cp "*)
    [ "\${FALSO_CP:-0}" = 0 ] || exit 1
    origen="$3"
    dest="$(printf '%s' "$4" | sed "s|^cotizador:/app/data|$FALSO_DATA|")"
    mkdir -p "$(dirname "$dest")"
    cp "$origen" "$dest"
    exit 0
    ;;
esac
exit 0
`;
    escribir(join(bin, 'docker'), dockerFalso, true);
    if (!existsSync('/usr/bin/flock')) escribir(join(bin, 'flock'), '#!/bin/sh\nexit 0\n', true);

    const envBase = {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      FALSO_LOG: log,
      FALSO_DATA: contenedorData,
    };
    const consultar = (extraEnv: Record<string, string> = {}) =>
      spawnSync(SHELL, ['-c', deployAndroid.scriptConsultarVersion, 'consultar', destino], {
        cwd: directorio,
        encoding: 'utf8',
        env: { ...envBase, ...extraEnv },
      });
    const publicar = (
      {
        apkBytes,
        manifiesto,
        shaArgumento,
        codigoArgumento,
        nombreArgumento,
      }: {
        apkBytes: Uint8Array;
        manifiesto: Record<string, unknown>;
        shaArgumento?: string;
        codigoArgumento?: number;
        nombreArgumento?: string;
      },
      extraEnv: Record<string, string> = {},
    ) => {
      const zip = zipSync(
        {
          'neltume-cotizador.apk': apkBytes,
          'version.json': strToU8(JSON.stringify(manifiesto, null, 2)),
        },
        { level: 0 },
      );
      const sha = shaArgumento ?? String(manifiesto.sha256);
      const codigo = String(codigoArgumento ?? manifiesto.versionCode);
      const nombre = String(nombreArgumento ?? manifiesto.versionName);
      return spawnSync(
        SHELL,
        ['-c', deployAndroid.scriptRemotoAndroid, 'publicar', destino, sha, codigo, nombre],
        {
          cwd: directorio,
          input: Buffer.from(zip),
          encoding: 'utf8',
          env: { ...envBase, ...extraEnv },
        },
      );
    };
    const llamadas = () => readFileSync(log, 'utf8').trim().split('\n').filter(Boolean);
    return { destino, contenedorData, consultar, publicar, llamadas };
  }

  it('consulta la versión publicada (vacía al inicio y JSON cuando ya existe)', async () => {
    const s1 = await prepararServidor();
    const r1 = s1.consultar();
    expect(r1.status, r1.stderr).toBe(0);
    expect(r1.stdout.trim()).toBe('');

    await rm(directorio!, { recursive: true, force: true });
    directorio = undefined;

    const s2 = await prepararServidor({ versionCode: 2, versionName: '1.1.0', sha256: 'a'.repeat(64) });
    const r2 = s2.consultar();
    expect(r2.status, r2.stderr).toBe(0);
    expect(JSON.parse(r2.stdout)).toMatchObject({ versionCode: 2, versionName: '1.1.0' });

    const r3 = s2.consultar({ FALSO_CORRIENDO: '0' });
    expect(r3.status).toBe(3);
    expect(r3.stderr).toMatch(/no está corriendo/);
  });

  it('crea /app/data/app en la primera publicación cuando el servidor no tiene ninguna versión', async () => {
    const { contenedorData, publicar } = await prepararServidor();
    expect(existsSync(join(contenedorData, 'app'))).toBe(false);
    const apkBytes = new Uint8Array(Buffer.from('primer-apk-v1.0.0'));
    const sha256 = createHash('sha256').update(apkBytes).digest('hex');
    const manifiesto = deployAndroid.construirManifiestoVersion({
      versionCode: 1,
      versionName: '1.0.0',
      sha256,
    });

    const r = publicar({ apkBytes, manifiesto });
    expect(r.status, r.stderr).toBe(0);
    expect(readFileSync(join(contenedorData, 'app/neltume-cotizador.apk'))).toEqual(Buffer.from(apkBytes));
    expect(JSON.parse(readFileSync(join(contenedorData, 'app/version.json'), 'utf8'))).toEqual(manifiesto);
  });

  it('publica atómicamente (APK antes que version.json), limpia temporales y verifica dentro del contenedor', async () => {
    const { contenedorData, publicar, llamadas } = await prepararServidor({
      versionCode: 2,
      versionName: '1.1.0',
      sha256: 'a'.repeat(64),
    });
    const apkBytes = new Uint8Array(Buffer.from('nuevo-apk-v1.2.0-firmado'));
    const sha256 = createHash('sha256').update(apkBytes).digest('hex');
    const manifiesto = deployAndroid.construirManifiestoVersion({
      versionCode: 3,
      versionName: '1.2.0',
      sha256,
      notas: 'Envío inmediato en el chat',
    });

    const r = publicar({ apkBytes, manifiesto });
    expect(r.status, r.stderr).toBe(0);
    expect(readFileSync(join(contenedorData, 'app/neltume-cotizador.apk'))).toEqual(Buffer.from(apkBytes));
    expect(JSON.parse(readFileSync(join(contenedorData, 'app/version.json'), 'utf8'))).toEqual(manifiesto);
    expect(existsSync(join(contenedorData, 'app/neltume-cotizador.apk.tmp'))).toBe(false);
    expect(existsSync(join(contenedorData, 'app/version.json.tmp'))).toBe(false);

    const orden = llamadas();
    const cpApk = orden.findIndex((l) => l.includes('neltume-cotizador.apk.tmp'));
    const cpManifest = orden.findIndex((l) => l.includes('version.json.tmp'));
    const mv = orden.findIndex((l) => l.includes('mv -f /app/data/app/neltume-cotizador.apk.tmp'));
    expect(cpApk).toBeGreaterThan(-1);
    expect(cpManifest).toBeGreaterThan(cpApk);
    expect(mv).toBeGreaterThan(cpManifest);
  });

  it('rechaza un APK corrupto y deja intacta la versión publicada', async () => {
    const inicial = { versionCode: 2, versionName: '1.1.0', sha256: 'a'.repeat(64) };
    const { contenedorData, publicar } = await prepararServidor(inicial);
    const apkBytes = new Uint8Array(Buffer.from('contenido-real'));
    const manifiesto = deployAndroid.construirManifiestoVersion({
      versionCode: 3,
      versionName: '1.2.0',
      sha256: 'b'.repeat(64),
    });

    const r = publicar({ apkBytes, manifiesto });
    expect(r.status).toBe(6);
    expect(r.stderr).toMatch(/corrupto/);
    expect(JSON.parse(readFileSync(join(contenedorData, 'app/version.json'), 'utf8'))).toEqual(inicial);
    expect(readFileSync(join(contenedorData, 'app/neltume-cotizador.apk'), 'utf8')).toBe('apk-anterior');
  });

  it('bloquea publicar un versionCode igual o menor al ya publicado bajo lock', async () => {
    const inicial = { versionCode: 3, versionName: '1.2.0', sha256: 'a'.repeat(64) };
    const { contenedorData, publicar } = await prepararServidor(inicial);
    const apkBytes = new Uint8Array(Buffer.from('apk-viejo'));
    const sha256 = createHash('sha256').update(apkBytes).digest('hex');
    const manifiesto = deployAndroid.construirManifiestoVersion({
      versionCode: 3,
      versionName: '1.2.1',
      sha256,
    });

    const r = publicar({ apkBytes, manifiesto });
    expect(r.status).toBe(10);
    expect(r.stderr).toMatch(/igual o más nueva/);
    expect(JSON.parse(readFileSync(join(contenedorData, 'app/version.json'), 'utf8'))).toEqual(inicial);
  });

  it('limpia temporales y conserva la versión anterior si falla docker compose cp', async () => {
    const inicial = { versionCode: 2, versionName: '1.1.0', sha256: 'a'.repeat(64) };
    const { contenedorData, publicar } = await prepararServidor(inicial);
    const apkBytes = new Uint8Array(Buffer.from('apk-nuevo'));
    const sha256 = createHash('sha256').update(apkBytes).digest('hex');
    const manifiesto = deployAndroid.construirManifiestoVersion({
      versionCode: 3,
      versionName: '1.2.0',
      sha256,
    });

    const r = publicar({ apkBytes, manifiesto }, { FALSO_CP: '1' });
    expect(r.status).toBe(7);
    expect(JSON.parse(readFileSync(join(contenedorData, 'app/version.json'), 'utf8'))).toEqual(inicial);
    expect(readFileSync(join(contenedorData, 'app/neltume-cotizador.apk'), 'utf8')).toBe('apk-anterior');
  });
});

describe('package.json y CLI de deploy:android', () => {
  it('declara el script npm run deploy:android apuntando al servidor de producción', () => {
    const pkg = JSON.parse(readFileSync(join(raiz, 'package.json'), 'utf8'));
    expect(pkg.scripts['deploy:android']).toBe(
      'node android/scripts/deploy.mjs --ssh chome --dir /srv/cotizador-neltume',
    );
  });

  it('muestra la ayuda sin conectar por SSH y valida banderas incompatibles', () => {
    const ayuda = spawnSync(process.execPath, [join(raiz, 'android/scripts/deploy.mjs'), '--help'], {
      encoding: 'utf8',
    });
    expect(ayuda.status, ayuda.stderr).toBe(0);
    expect(ayuda.stdout).toContain('npm run deploy:android');
    expect(ayuda.stdout).toContain('--minor');
    expect(ayuda.stdout).toContain('--obligatoria');
    expect(ayuda.stdout).toContain('--solo-apk');

    const invalido = spawnSync(
      process.execPath,
      [join(raiz, 'android/scripts/deploy.mjs'), '--solo-verificar', '--sin-verificar'],
      { encoding: 'utf8' },
    );
    expect(invalido.status).toBe(1);
    expect(invalido.stderr).toMatch(/no van juntos/);

    const publicar = spawnSync(SHELL, [join(raiz, 'android/scripts/publicar.sh')], { encoding: 'utf8' });
    expect(publicar.status).toBe(1);
    expect(publicar.stderr).toContain('npm run deploy:android');
  });
});
