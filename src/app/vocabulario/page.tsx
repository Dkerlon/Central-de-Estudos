import { redirect } from 'next/navigation';

/** O vocabulário agora é a categoria "Vocabulário" do módulo de Flashcards (mesmos dados e histórico). */
export default async function Page({ searchParams }: { searchParams: Promise<{ novo?: string }> }) {
  const sp = await searchParams;
  redirect(sp.novo === '1' ? '/flashcards?novo=vocab' : '/flashcards?tab=cards&cat=VOCAB');
}
