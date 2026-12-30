/**
 * Runs `check` until it no longer throws, then gives what it returns; the last error after `ms`. For what
 * arrives by a promise: on a busy machine a fixed wait ends before it.
 * Compare texts or numbers: describing an element that does not match takes longer than the wait.
 */
export async function eventually<T>(check: () => T, ms = 3000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    try {
      return check();
    } catch (error) {
      if (Date.now() > end) throw error;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  }
}
