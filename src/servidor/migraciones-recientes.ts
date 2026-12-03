import type Database from 'better-sqlite3';
import { COLUMNAS_LOGISTICA, COLUMNAS_RECEPTOR } from './despacho-bd';

// Migraciones del esquema desde la v30, fuera de base-datos.ts para que ese archivo no siga creciendo. Las llama
// `crearEsquema` en orden; cada una agrega solo lo que falta, así que repetirlas no cambia nada.

/** Columnas actuales de una tabla; las migraciones agregan solo las que faltan. */
const columnasDe = (db: Database.Database, tabla: string) =>
  (db.pragma(`table_info(${tabla})`) as { name: string }[]).map((columna) => columna.name);

export function migrarDesde30(db: Database.Database, version: number) {
  if (version < 30)
    db.transaction(() => {
      // v30: documento pedido (boleta/factura) y datos del receptor de facturación (independientes del cliente).
      const cols = columnasDe(db, 'cotizaciones');
      for (const col of [
        'facturacion_documento',
        'facturacion_razon_social',
        'facturacion_rut',
        'facturacion_giro',
        'facturacion_direccion',
        'facturacion_comuna',
        'facturacion_correo',
      ])
        if (!cols.includes(col)) db.exec(`ALTER TABLE cotizaciones ADD COLUMN ${col} TEXT;`);
      db.exec('PRAGMA user_version = 30;');
    }).immediate();
  if (version < 31)
    db.transaction(() => {
      // v31: registro de clientes frecuentes (RUT único entre activos) y su tabla de auditoría.
      db.exec(`
        CREATE TABLE IF NOT EXISTS clientes (
          id TEXT PRIMARY KEY,
          nombre TEXT NOT NULL,
          nombre_normalizado TEXT NOT NULL,
          rut TEXT,
          rut_compacto TEXT,
          giro TEXT,
          telefono TEXT,
          direccion TEXT,
          comuna TEXT,
          correo TEXT,
          notas TEXT,
          documento_habitual TEXT CHECK (documento_habitual IN ('boleta', 'factura')),
          factura_razon_social TEXT,
          factura_rut TEXT,
          factura_giro TEXT,
          factura_direccion TEXT,
          factura_comuna TEXT,
          factura_correo TEXT,
          creado TEXT NOT NULL,
          actualizado TEXT NOT NULL,
          creado_por TEXT,
          actualizado_por TEXT,
          eliminado TEXT,
          eliminado_por TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_clientes_nombre
          ON clientes(nombre_normalizado)
          WHERE eliminado IS NULL;
        CREATE UNIQUE INDEX IF NOT EXISTS idx_clientes_rut_unico
          ON clientes(rut_compacto)
          WHERE rut_compacto IS NOT NULL AND eliminado IS NULL;
        CREATE TABLE IF NOT EXISTS auditoria_clientes (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          cliente_id TEXT NOT NULL REFERENCES clientes(id) ON DELETE RESTRICT,
          fecha TEXT NOT NULL,
          actor TEXT,
          accion TEXT NOT NULL CHECK (accion IN ('crear', 'editar', 'eliminar')),
          detalle TEXT NOT NULL,
          antes_json TEXT,
          despues_json TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_auditoria_clientes_cliente
          ON auditoria_clientes(cliente_id, id DESC);
        CREATE INDEX IF NOT EXISTS idx_auditoria_clientes_fecha
          ON auditoria_clientes(id DESC);
        PRAGMA user_version = 31;
      `);
    }).immediate();
  if (version < 32)
    db.transaction(() => {
      // v32: logística de Despachos (fecha programada, guía, seguimiento y salida). La salida de los pedidos ya
      // despachados es la del último evento «despachada»; sin evento queda vacía.
      const cols = columnasDe(db, 'cotizaciones');
      for (const col of COLUMNAS_LOGISTICA)
        if (!cols.includes(col)) db.exec(`ALTER TABLE cotizaciones ADD COLUMN ${col} TEXT;`);
      db.exec(`
        UPDATE cotizaciones SET despacho_fecha_salida = (
          SELECT MAX(e.fecha) FROM eventos e WHERE e.cotizacion_id = cotizaciones.id AND e.tipo = 'despachada'
        )
        WHERE estado_operativo IN ('despachada', 'completada') AND despacho_fecha_salida IS NULL;
        PRAGMA user_version = 32;
      `);
    }).immediate();
  if (version < 33)
    db.transaction(() => {
      // v33: datos de quien recibe (nota de pedido de Panguipulli). Solo agrega columnas vacías: las cotizaciones y las
      // notas existentes quedan sin ellos y se siguen leyendo igual.
      const cotizaciones = columnasDe(db, 'cotizaciones');
      const notas = columnasDe(db, 'notas_pedido');
      for (const col of COLUMNAS_RECEPTOR) {
        if (!cotizaciones.includes(`despacho_${col}`)) db.exec(`ALTER TABLE cotizaciones ADD COLUMN despacho_${col} TEXT;`);
        if (!notas.includes(col)) db.exec(`ALTER TABLE notas_pedido ADD COLUMN ${col} TEXT;`);
      }
      db.exec('PRAGMA user_version = 33;');
    }).immediate();
  if (version < 34)
    db.transaction(() => {
      // v34: precio de venta sin IVA fijo de un producto («cuesta $18.200 y se vende a $36.400»). Va en las dos tablas
      // de productos (la consulta del catálogo las une) y en las líneas guardadas, para que el margen estándar de una
      // línea siga siendo el de su producto. Solo agrega columnas vacías: todo lo existente se vende como antes.
      for (const tabla of TABLAS_PRECIO_VENTA)
        if (!columnasDe(db, tabla).includes('precio_venta')) db.exec(`ALTER TABLE ${tabla} ADD COLUMN precio_venta REAL;`);
      db.exec('PRAGMA user_version = 34;');
    }).immediate();
}

/** Tablas con la columna `precio_venta` (v34): los productos del catálogo y las líneas guardadas de cada documento. */
export const TABLAS_PRECIO_VENTA = ['productos_catalogo', 'productos_adicionales', 'cotizacion_lineas', 'nota_lineas'] as const;
