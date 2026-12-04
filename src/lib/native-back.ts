type BackGuard = () => boolean;

const guards: BackGuard[] = [];

/**
 * Registers a handler for the Android hardware back button. The most recently
 * registered guard runs first and returns true when it consumed the press.
 */
export function pushBackGuard(guard: BackGuard): () => void {
  guards.push(guard);
  return () => {
    const index = guards.indexOf(guard);
    if (index >= 0) guards.splice(index, 1);
  };
}

export function runBackGuard(): boolean {
  const guard = guards[guards.length - 1];
  return guard ? guard() : false;
}
