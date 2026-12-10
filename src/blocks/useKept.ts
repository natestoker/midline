import { useCallback, useState } from 'react';
import type { Runtime } from '../engine/runtime';

// useState for learner state inside a block (the choice picked, where items
// were dropped, a shuffled order). The value is also kept by the runtime, so
// a slide set to resume on revisit shows it again; a slide that resets
// starts from `init`, because the runtime forgets the slide's values when the
// learner comes back to it fresh.
export function useKept<T>(runtime: Runtime, blockId: string, key: string, init: T | (() => T)): [T, (next: T | ((prev: T) => T)) => void] {
  const [value, setValue] = useState<T>(() => {
    const had = runtime.keptValue(blockId, key);
    if (had !== undefined) return had as T;
    const first = typeof init === 'function' ? (init as () => T)() : init;
    runtime.keepValue(blockId, key, first);
    return first;
  });
  const set = useCallback((next: T | ((prev: T) => T)) => {
    setValue((prev) => {
      const v = typeof next === 'function' ? (next as (p: T) => T)(prev) : next;
      runtime.keepValue(blockId, key, v);
      return v;
    });
  }, [runtime, blockId, key]);
  return [value, set];
}
