'use client';
import { useState } from 'react';
import { leerPesos } from '@/negocio/cifras';
import { pesos } from '@/negocio/precios';
import { fechaLocal } from '@/negocio/vigencia';
import estilos from './pago-operacion.module.css';

/** Lo que escribe «Saldo completo» en el monto: el saldo con separador de miles, como al salir del campo. */
export const montoSaldoCompleto = (saldo: number) => saldo.toLocaleString('es-CL');

interface Props {
  /** Lo que falta pagar (mayor que cero: sin saldo, el seguimiento no muestra el formulario). */
  saldo: number;
  ocupado: boolean;
  rangoFecha: { min: string | null; max: string };
  explicarFecha: (campo: HTMLInputElement, de: string) => void;
  /** Ejecuta una acción sobre la cotización abierta con su versión; responde si se aplicó. */
  flujo: (accion: Record<string, unknown>) => Promise<boolean>;
}

/**
 * Formulario «Registrar pago» del seguimiento: monto (con «Saldo completo», que lo llena con lo pendiente, como en la
 * app), fecha y observación. El servidor valida el monto y la fecha; aquí se avisa antes de enviarlo.
 */
export function PagoOperacion({ saldo, ocupado, rangoFecha, explicarFecha, flujo }: Props) {
  const [errorPago, setErrorPago] = useState('');
  const [montoPago, setMontoPago] = useState('');
  const [fechaPago, setFechaPago] = useState(() => fechaLocal(new Date()));
  const [observacionPago, setObservacionPago] = useState('');
  async function registrarPago(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const monto = leerPesos(montoPago);
    if (ocupado) return;
    const error = !Number.isSafeInteger(monto) ? 'Escribe un monto en pesos, sin decimales.' : monto <= 0 ? 'Escribe un monto mayor que cero.' : monto > saldo ? `Máximo ${pesos(saldo)}.` : '';
    setErrorPago(error);
    if (error) return;
    if (await flujo({ tipo: 'pago', monto, fecha: fechaPago || undefined, observacion: observacionPago || null })) {
      setMontoPago('');
      setObservacionPago('');
    }
  }
  return (
    // Sin noValidate: una fecha a medio escribir llega vacía y el servidor pondría la de hoy; el navegador la frena.
    <form className="workflow-payment" onSubmit={registrarPago}>
      <div className="ia-field">
        <span className={estilos.encabezado}>
          <label htmlFor="monto-recibido">Monto recibido (máx. {pesos(saldo)})</label>
          <button
            type="button"
            className={`link ${estilos.saldo}`}
            disabled={ocupado}
            onClick={() => {
              setMontoPago(montoSaldoCompleto(saldo));
              setErrorPago('');
            }}
          >
            Saldo completo
          </button>
        </span>
        <input id="monto-recibido" inputMode="numeric" value={montoPago} onChange={(e) => { setMontoPago(e.target.value); setErrorPago(''); }} aria-invalid={errorPago ? true : undefined} aria-describedby={errorPago ? 'monto-recibido-error' : undefined} onBlur={() => { const n = leerPesos(montoPago); if (Number.isSafeInteger(n) && n > 0) setMontoPago(n.toLocaleString('es-CL')); }} placeholder="0" disabled={ocupado} />
      </div>
      <label className="ia-field"><span>Fecha del pago</span><input type="date" value={fechaPago} min={rangoFecha.min ?? undefined} max={rangoFecha.max} onInvalid={(e) => explicarFecha(e.currentTarget, 'del pago')} onChange={(e) => { e.currentTarget.setCustomValidity(''); setFechaPago(e.target.value); }} disabled={ocupado} /></label>
      <label className="ia-field"><span>Observación</span><input value={observacionPago} onChange={(e) => setObservacionPago(e.target.value)} maxLength={500} placeholder="Transferencia, anticipo…" disabled={ocupado} /></label>
      <button type="submit" className="button secondary" disabled={ocupado || leerPesos(montoPago) <= 0}>Registrar pago</button>
      {errorPago && <small id="monto-recibido-error" className="campo-error" role="alert">{errorPago}</small>}
    </form>
  );
}
