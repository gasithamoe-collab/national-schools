import { runOptimizer, type OptimizerInput } from './optimizer';

self.onmessage = (event: MessageEvent<OptimizerInput>) => {
  try {
    const result = runOptimizer(event.data);
    self.postMessage({ ok: true, result });
  } catch (err) {
    self.postMessage({ ok: false, error: (err as Error).message });
  }
};
