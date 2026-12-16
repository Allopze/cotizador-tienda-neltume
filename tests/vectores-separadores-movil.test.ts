// Paridad con la app de Android para los separadores del detalle (src/negocio/separadores.ts): corre las reglas de la
// web sobre una tabla de entradas y compara el resultado con android/nucleo/src/test/resources/vectores/separadores.json.
// Las pruebas Kotlin del núcleo (`./gradlew :nucleo:test` en android/) verifican las mismas entradas con las funciones
// portadas (nucleo/reglas/Separadores.kt). Va aparte de vectores.json: estas reglas no dependen del idioma ni de la hora.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  filasDetalle,
  moverItemEnDetalle,
  moverSeparador,
  normalizarSeparadores,
  separadoresTrasMover,
  type Separador,
} from '@/negocio/separadores';

const ARCHIVO = join(
  dirname(new URL(import.meta.url).pathname),
  '../android/nucleo/src/test/resources/vectores/separadores.json',
);

const s = (id: string, posicion: number, tipo: Separador['tipo'] = 'espacio', texto: string | null = null): Separador => ({
  id,
  tipo,
  posicion,
  texto,
});
/** Listas de separadores de prueba, con el total de ítems de la cotización. */
const LISTAS: { total: number; separadores: Separador[] }[] = [
  { total: 0, separadores: [] },
  { total: 3, separadores: [] },
  { total: 3, separadores: [s('t', 0, 'titulo', 'Puertas'), s('l', 2, 'linea'), s('e', 3)] },
  { total: 3, separadores: [s('a', 2), s('b', 0, 'titulo', 'Baños'), s('c', 2, 'linea'), s('d', 9)] },
  { total: 2, separadores: [s('x', -1, 'titulo', '  '), s('y', 1, 'titulo', '  Marcos ')] },
  { total: 4, separadores: [s('h', 2, 'titulo', 'Dormitorios')] },
];

function vectores() {
  return {
    normalizar: LISTAS.map(({ total, separadores }) => ({
      entrada: { total, separadores },
      salida: normalizarSeparadores(separadores, total),
    })),
    filasDetalle: LISTAS.map(({ total, separadores }) => ({
      entrada: { total, separadores },
      salida: filasDetalle(total, separadores).map((f) => (f.tipo === 'item' ? { item: f.indice } : { separador: f.separador.id })),
    })),
    moverSeparador: LISTAS.flatMap(({ total, separadores }) =>
      separadores.flatMap((sep) =>
        (['arriba', 'abajo'] as const).map((hacia) => ({
          entrada: { total, separadores, id: sep.id, hacia },
          salida: moverSeparador(separadores, sep.id, hacia, total),
        })),
      ),
    ),
    moverItemEnDetalle: LISTAS.flatMap(({ total, separadores }) =>
      Array.from({ length: total }, (_, indice) =>
        (['arriba', 'abajo'] as const).map((hacia) => ({
          entrada: { total, separadores, indice, hacia },
          salida: moverItemEnDetalle(separadores, indice, hacia, total),
        })),
      ).flat(),
    ),
    separadoresTrasMover: LISTAS.flatMap(({ total, separadores }) =>
      Array.from({ length: total }, (_, desde) =>
        Array.from({ length: total }, (_, hasta) => ({
          entrada: { total, separadores, desde, hasta },
          salida: separadoresTrasMover(separadores, desde, hasta, total),
        })),
      ).flat(2),
    ),
  };
}

describe('vectores de paridad de los separadores con la app de Android', () => {
  it('coinciden con android/nucleo/src/test/resources/vectores/separadores.json', () => {
    const generado = `${JSON.stringify(vectores(), null, 1)}\n`;
    if (process.env.ACTUALIZAR_VECTORES === '1') {
      mkdirSync(dirname(ARCHIVO), { recursive: true });
      writeFileSync(ARCHIVO, generado);
    }
    let guardado = '';
    try {
      guardado = readFileSync(ARCHIVO, 'utf8');
    } catch {
      guardado = '';
    }
    expect(
      guardado === generado,
      'Cambió una regla de los separadores que también usa la app de Android. Corre `ACTUALIZAR_VECTORES=1 npx vitest run tests/vectores-separadores-movil.test.ts` y luego `./gradlew :nucleo:test` en android/ para portar el cambio.',
    ).toBe(true);
  });
});
