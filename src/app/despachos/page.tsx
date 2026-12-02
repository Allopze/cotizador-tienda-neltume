import type { Metadata } from 'next';
import { Suspense } from 'react';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { auth } from '@/servidor/autenticacion';
import { validarConfiguracionAutenticacion } from '@/servidor/autenticacion-config';
import { PantallaDespachos } from './pantalla-despachos';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Neltume · Despachos' };

export default async function DespachosPage() {
  validarConfiguracionAutenticacion();
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect('/login');
  // Los filtros se leen de la URL en el cliente (useSearchParams).
  return (
    <Suspense>
      <PantallaDespachos email={session.user.email} nombre={session.user.name || session.user.email} />
    </Suspense>
  );
}
