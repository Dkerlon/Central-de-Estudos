'use client';
import { ErrorState } from '@/components/ui';

export default function Error({ error, reset }: { error: Error; reset: () => void }) {
  return <ErrorState message={`Algo deu errado: ${error.message}`} onRetry={reset} />;
}
