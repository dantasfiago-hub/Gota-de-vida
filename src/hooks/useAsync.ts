import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';

/** Carrega dados assíncronos com estados de loading/erro e recarrega ao focar a tela. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // só a chamada mais recente pode atualizar a tela (uma resposta antiga e lenta não sobrescreve a nova)
  const latest = useRef(0);

  const run = useCallback(async () => {
    const id = ++latest.current;
    try {
      setError(null);
      const result = await fn();
      if (id === latest.current) setData(result);
    } catch (e) {
      if (id === latest.current) setError(e instanceof Error ? e.message : 'Não foi possível carregar os dados.');
    } finally {
      if (id === latest.current) setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useFocusEffect(
    useCallback(() => {
      run();
    }, [run]),
  );

  return { data, loading, error, reload: run, setData };
}
