import { useEffect, useRef } from 'react';

/** Longer than the pause between two quick taps. */
const SETTLE_MS = 500;

/**
 * Something that opens under the finger must not take the second half of a double tap.
 * Returns a check that is true once `visible` has been on screen for a moment.
 */
export default function useSettled(visible: boolean): () => boolean {
  const since = useRef(Infinity);
  useEffect(() => {
    since.current = visible ? Date.now() : Infinity;
  }, [visible]);
  return () => Date.now() - since.current > SETTLE_MS;
}
