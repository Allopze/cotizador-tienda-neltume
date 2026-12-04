import Database from 'better-sqlite3';

// Una base se puede quedar con el esquema incompleto si la migró un estado intermedio del código que alcanzó a
// escribir `user_version` sin aplicar todas las columnas de su bloque (pasó con la v29: `despacho_huella` y
// `emisiones_en_curso.numero`). Como `crearEsquema` se cree el número, esa base ya nunca vuelve a pasar por el bloque
// y falla al guardar.
//
// Aquí no se duplica la lista de columnas: se crea una base en memoria corriendo las mismas migraciones y se toma de
// ahí el esquema que el código espera. Sirve para reparar lo que falte y para que /api/salud lo delate.

type Migrar = (db: Database.Database) => void;

interface TablaCanonica {
  /** El `CREATE TABLE` tal como lo dejó la migración, para recrear la tabla completa si falta. */
  sql: string;
  /** Nombre de columna → definición sin el nombre, para `ALTER TABLE ... ADD COLUMN`. */
  columnas: Map<string, string>;
}

interface Referencia {
  tablas: Map<string, TablaCanonica>;
  indices: { nombre: string; sql: string }[];
}

/** El esquema de referencia se arma una vez por proceso: el código no cambia mientras corre. */
let referencia: Referencia | undefined;

const RESTRICCION_DE_TABLA = /^(primary|unique|check|foreign|constraint)\b/i;

function cuerpoDeTabla(sql: string) {
  return sql.slice(sql.indexOf('(') + 1, sql.lastIndexOf(')'));
}

/** Separa por comas de primer nivel: los `CHECK (x IN (a, b))` traen comas propias. */
function separarDefiniciones(cuerpo: string) {
  const partes: string[] = [];
  let profundidad = 0;
  let comilla: string | null = null;
  let inicio = 0;
  for (let i = 0; i < cuerpo.length; i++) {
    const caracter = cuerpo[i];
    if (comilla) {
      if (caracter === comilla) comilla = null;
      continue;
    }
    if (caracter === "'" || caracter === '"' || caracter === '`') comilla = caracter;
    else if (caracter === '(') profundidad++;
    else if (caracter === ')') profundidad--;
    else if (caracter === ',' && profundidad === 0) {
      partes.push(cuerpo.slice(inicio, i));
      inicio = i + 1;
    }
  }
  partes.push(cuerpo.slice(inicio));
  return partes;
}

const NOMBRE_Y_DEFINICION = /^(?:"([^"]+)"|`([^`]+)`|\[([^\]]+)\]|([A-Za-z_][\w$]*))\s+([\s\S]+)$/;

function columnasDeTabla(sql: string) {
  const columnas = new Map<string, string>();
  for (const parte of separarDefiniciones(cuerpoDeTabla(sql))) {
    const texto = parte.trim();
    if (!texto || RESTRICCION_DE_TABLA.test(texto)) continue;
    const partes = NOMBRE_Y_DEFINICION.exec(texto);
    if (!partes) continue;
    const nombre = partes[1] ?? partes[2] ?? partes[3] ?? partes[4];
    columnas.set(nombre, partes[5].trim());
  }
  return columnas;
}

function leerReferencia(migrar: Migrar): Referencia {
  if (referencia) return referencia;
  const memoria = new Database(':memory:');
  try {
    migrar(memoria);
    const tablas = new Map<string, TablaCanonica>();
    for (const { name, sql } of memoria
      .prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND sql IS NOT NULL")
      .all() as { name: string; sql: string }[])
      tablas.set(name, { sql, columnas: columnasDeTabla(sql) });
    const indices = (
      memoria
        .prepare("SELECT name, sql FROM sqlite_master WHERE type = 'index' AND sql IS NOT NULL")
        .all() as {
        name: string;
        sql: string;
      }[]
    ).map(({ name, sql }) => ({ nombre: name, sql }));
    referencia = { tablas, indices };
  } finally {
    memoria.close();
  }
  return referencia;
}

export interface DiferenciaEsquema {
  tablas: string[];
  columnas: { tabla: string; columna: string }[];
  indices: string[];
}

/** Lo que le falta a `db` para tener el esquema que producen las migraciones. No modifica nada. */
export function revisarEsquema(db: Database.Database, migrar: Migrar): DiferenciaEsquema {
  const esperado = leerReferencia(migrar);
  const presentes = new Set(
    (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map(
      (t) => t.name,
    ),
  );
  const indices = new Set(
    (db.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all() as { name: string }[]).map(
      (i) => i.name,
    ),
  );
  const tablas: string[] = [];
  const columnas: { tabla: string; columna: string }[] = [];
  for (const [tabla, canonica] of esperado.tablas) {
    if (!presentes.has(tabla)) {
      tablas.push(tabla);
      continue;
    }
    const actuales = new Set(
      (db.pragma(`table_info("${tabla}")`) as { name: string }[]).map((columna) => columna.name),
    );
    for (const columna of canonica.columnas.keys())
      if (!actuales.has(columna)) columnas.push({ tabla, columna });
  }
  return {
    tablas,
    columnas,
    indices: esperado.indices.map((i) => i.nombre).filter((nombre) => !indices.has(nombre)),
  };
}

/**
 * Agrega lo que falte (tablas, columnas, índices) sin tocar `user_version` ni los datos. Es idempotente: en una base
 * sana no hace nada. Devuelve las columnas reparadas, para dejarlo en el registro.
 */
export function repararEsquema(db: Database.Database, migrar: Migrar) {
  const diferencia = revisarEsquema(db, migrar);
  if (!diferencia.tablas.length && !diferencia.columnas.length && !diferencia.indices.length) return [];

  const esperado = leerReferencia(migrar);
  // `ADD COLUMN` no admite PRIMARY KEY ni UNIQUE: si falta una de esas, la tabla necesita reconstruirse a mano.
  const sinReparacion = diferencia.columnas.filter(({ tabla, columna }) =>
    /\b(primary\s+key|unique)\b/i.test(esperado.tablas.get(tabla)!.columnas.get(columna)!),
  );
  if (sinReparacion.length)
    throw new Error(
      `La base no tiene columnas que no se pueden agregar sin reconstruir la tabla: ${sinReparacion
        .map(({ tabla, columna }) => `${tabla}.${columna}`)
        .join(', ')}. Restaura un respaldo o ejecuta npm run migrar:sqlite.`,
    );

  db.transaction(() => {
    for (const tabla of diferencia.tablas) db.exec(esperado.tablas.get(tabla)!.sql);
    for (const { tabla, columna } of diferencia.columnas)
      db.exec(
        `ALTER TABLE "${tabla}" ADD COLUMN "${columna}" ${esperado.tablas.get(tabla)!.columnas.get(columna)!}`,
      );
    for (const nombre of diferencia.indices)
      db.exec(esperado.indices.find((indice) => indice.nombre === nombre)!.sql);
  }).immediate();
  return diferencia.columnas;
}
