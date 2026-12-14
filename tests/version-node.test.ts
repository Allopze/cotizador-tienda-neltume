import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error: script de Node sin tipos.
import { errorVersionNode } from '../scripts/verificar.mjs';

describe('versión de Node de la verificación', () => {
  it('acepta la versión mayor de .node-version y rechaza otra con la causa y cómo cambiarla', () => {
    expect(errorVersionNode('24\n', '24.24.0')).toBeNull();
    expect(errorVersionNode('v24', '24.21.0')).toBeNull();
    const error = errorVersionNode('24\n', '22.13.1');
    expect(error).toContain('Node 24');
    expect(error).toContain('Node 22.13.1');
    expect(error).toContain('fnm use');
    // Sin .node-version no se exige nada.
    expect(errorVersionNode(null, '22.13.1')).toBeNull();
  });

  it('.node-version fija la misma versión mayor que el Dockerfile', () => {
    const fijada = readFileSync('.node-version', 'utf8').trim();
    const imagenes = [...readFileSync('Dockerfile', 'utf8').matchAll(/^FROM node:(\d+)/gm)].map((m) => m[1]);
    expect(imagenes.length).toBeGreaterThan(0);
    for (const imagen of imagenes) expect(imagen).toBe(fijada);
  });
});
