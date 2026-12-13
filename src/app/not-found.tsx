import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="flex flex-col items-center py-24 text-center">
      <h1 className="text-2xl font-semibold">Página não encontrada</h1>
      <p className="mt-1 text-muted">O endereço não existe ou o item foi removido.</p>
      <Link href="/" className="mt-4 rounded-lg bg-primary px-4 py-2 text-primary-fg">Voltar ao Dashboard</Link>
    </div>
  );
}
