// Mide si la IA real entiende las acciones del chat general (crear productos, la cotización misma, lo que pasa después
// de aprobar) con los casos de evals/acciones.json. La respuesta de la IA pasa por las mismas funciones del servidor
// que en la app: se mide la acción que vería la persona para confirmar.
//
//   npm run evaluar:acciones                        modelo de CMD_MODEL (.env.local); sin él, el de Ajustes
//   npm run evaluar:acciones -- --modelos a,b       compara modelos
//   npm run evaluar:acciones -- --caso pago-lucas   un caso (se puede repetir)
//   npm run evaluar:acciones -- --repeticiones 3    cada caso 3 veces: bien solo si las 3 lo están
//   npm run evaluar:acciones -- --min 0.95          sale con error si menos del 95 % de los casos está bien
//
// Deja el informe en data/test-evaluar-acciones/<fecha>-<modelo>.json. No toca ninguna cotización (no usa la base
// salvo para leer la clave, el modelo y el catálogo). Llama al proveedor de IA: tiene un costo (pequeño).
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { CommandCodeLLM } from '../src/asistente/llm';
import { leerAjustesIA, leerClaveCommandCode } from '../src/servidor/ajustes-ia';
import { cargarCatalogo } from '../src/servidor/catalogo';
import { correccionAcciones } from '../src/servidor/chat';
import {
  casosAccionSchema,
  contextoDeCaso,
  evaluarResultado,
  resultadoDeSalida,
  type CasoAccion,
  type ResultadoAccion,
} from '../src/servidor/evaluar-accion';

const { values } = parseArgs({
  options: {
    modelos: { type: 'string' },
    caso: { type: 'string', multiple: true },
    repeticiones: { type: 'string', default: '1' },
    paralelo: { type: 'string', default: '4' },
    min: { type: 'string' },
    casos: { type: 'string', default: 'evals/acciones.json' },
    salida: { type: 'string', default: 'data/test-evaluar-acciones' },
  },
});
const casos = casosAccionSchema
  .parse(JSON.parse(await readFile(values.casos!, 'utf8')))
  .filter((c) => !values.caso?.length || values.caso.includes(c.id));
if (!casos.length) throw new Error('Ningún caso coincide con --caso.');
const clave = leerClaveCommandCode();
if (!clave) throw new Error('Falta la clave de CommandCode: configúrala en Ajustes o en CMD_API_KEY.');
const modelos =
  values.modelos?.split(',').map((m) => m.trim()).filter(Boolean) ??
  [process.env.CMD_MODEL?.trim() || leerAjustesIA().commandcode.modelo];
const repeticiones = Math.max(1, Math.floor(Number(values.repeticiones)) || 1);
const paralelo = Math.max(1, Math.floor(Number(values.paralelo)) || 4);
const catalogo = await cargarCatalogo();
const productos = catalogo.todos();

const conColor = process.stdout.isTTY && !process.env.NO_COLOR;
const pintar = (codigo: string) => (t: string) => (conColor ? `\x1b[${codigo}m${t}\x1b[0m` : t);
const [verde, rojo, tenue] = [pintar('32'), pintar('31'), pintar('2')];

interface Corrida {
  resultado: ResultadoAccion | null;
  errores: string[];
  ms: number;
}
async function correr(llm: CommandCodeLLM, caso: CasoAccion): Promise<Corrida> {
  const inicio = Date.now();
  try {
    // La misma revisión del servidor que en la app: en una aprobada, un cambio del pedido se devuelve a la IA.
    const salida = await llm.interpretar(contextoDeCaso(caso, catalogo), {
      revisar: (s) => correccionAcciones(s, caso.cotizacion.estado, caso.mensaje),
    });
    const resultado = resultadoDeSalida(caso, salida, productos);
    return { resultado, errores: evaluarResultado(caso, resultado), ms: Date.now() - inicio };
  } catch (error) {
    return { resultado: null, errores: [`error del proveedor: ${(error as Error).message}`], ms: Date.now() - inicio };
  }
}

/** Corre `tareas` con a lo más `n` a la vez, en orden de entrega. */
async function enParalelo<T>(tareas: (() => Promise<T>)[], n: number): Promise<T[]> {
  const resultados: T[] = new Array(tareas.length);
  let siguiente = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, tareas.length) }, async () => {
      while (siguiente < tareas.length) {
        const i = siguiente++;
        resultados[i] = await tareas[i]();
      }
    }),
  );
  return resultados;
}

let falla = false;
for (const modelo of modelos) {
  const llm = new CommandCodeLLM(modelo, clave);
  console.log(`\nModelo: ${modelo} · ${casos.length} casos × ${repeticiones}`);
  const porCaso = await enParalelo(
    casos.map((caso) => async () => {
      const corridas: Corrida[] = [];
      for (let i = 0; i < repeticiones; i++) corridas.push(await correr(llm, caso));
      const bien = corridas.every((c) => !c.errores.length);
      console.log(`${bien ? verde('✓') : rojo('✗')} ${caso.id} ${tenue(`— ${caso.descripcion}`)}`);
      if (!bien) {
        console.log(`   ${tenue(`«${caso.mensaje}»`)}`);
        for (const [i, c] of corridas.entries())
          if (c.errores.length)
            console.log(`   ${repeticiones > 1 ? `[${i + 1}] ` : ''}${c.errores.join('\n      ')}${c.resultado ? tenue(` (herramienta ${c.resultado.herramienta})`) : ''}`);
      }
      return { caso, corridas, bien };
    }),
    paralelo,
  );
  const bien = porCaso.filter((c) => c.bien).length;
  const precision = bien / porCaso.length;
  const corridasBien = porCaso.flatMap((c) => c.corridas).filter((c) => !c.errores.length).length;
  const corridasTotal = porCaso.length * repeticiones;
  console.log(
    `\n${modelo}: ${bien}/${porCaso.length} casos bien (${(precision * 100).toFixed(1)} %) · ${corridasBien}/${corridasTotal} corridas bien`,
  );
  await mkdir(values.salida!, { recursive: true });
  const archivo = join(values.salida!, `${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}-${modelo.replace(/[^\w.-]+/g, '_')}.json`);
  await writeFile(
    archivo,
    JSON.stringify(
      {
        modelo,
        fecha: new Date().toISOString(),
        repeticiones,
        precision,
        casos: porCaso.map(({ caso, corridas, bien }) => ({
          id: caso.id,
          mensaje: caso.mensaje,
          bien,
          corridas: corridas.map((c) => ({ errores: c.errores, ms: c.ms, resultado: c.resultado })),
        })),
      },
      null,
      2,
    ),
  );
  console.log(tenue(`Informe: ${archivo}`));
  if (values.min !== undefined && precision < Number(values.min)) falla = true;
}
if (falla) process.exitCode = 1;
