import { useCallback, useEffect, useRef } from 'react';

/**
 * Returns a stable function that waits until `condition` is true:
 * its promise resolves right away if it already is,
 * otherwise after the first render where it is.
 */
export default function useWaitUntil(condition: boolean): () => Promise<void> {
  const isTrue = useRef(condition);
  const waiting = useRef<(() => void)[]>([]);

  useEffect(() => {
    isTrue.current = condition;
    if (!condition) return;
    waiting.current.forEach((resolve) => resolve());
    waiting.current = [];
  }, [condition]);

  return useCallback(async () => {
    if (isTrue.current) return;
    await new Promise<void>((resolve) => {
      waiting.current.push(resolve);
    });
  }, []);
}
