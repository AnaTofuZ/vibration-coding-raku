export function createPerlWorker(): Worker {
  return new Worker(new URL('./perl-runner.worker.ts', import.meta.url), { type: 'module' })
}

export function createRakuWorker(): Worker {
  return new Worker(new URL('./raku-runner.worker.ts', import.meta.url), { type: 'module' })
}
