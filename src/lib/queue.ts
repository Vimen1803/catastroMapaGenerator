/**
 * Ejecuta `worker` sobre cada elemento con un máximo de `concurrency`
 * tareas simultáneas. Respeta el orden de lanzamiento y se detiene
 * (sin lanzar nuevas tareas) si se aborta la señal.
 */
export async function runQueue<T>(
  items: readonly T[],
  worker: (item: T, index: number) => Promise<void>,
  { concurrency = 4, signal }: { concurrency?: number; signal?: AbortSignal } = {},
): Promise<void> {
  let next = 0;

  async function lane() {
    while (next < items.length && !signal?.aborted) {
      const i = next++;
      await worker(items[i], i);
    }
  }

  const lanes = Array.from({ length: Math.min(concurrency, items.length) }, lane);
  await Promise.all(lanes);
}
