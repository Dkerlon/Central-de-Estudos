import { redirect } from 'next/navigation';

export default function Page() {
  redirect('/flashcards/revisar?cat=VOCAB');
}
