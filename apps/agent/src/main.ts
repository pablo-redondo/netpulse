import { createCheckRunner } from '@netpulse/checks';
import { Agent } from './agent';
import { ApiClient } from './api-client';
import { serverUrl } from './server-url';
import { Store } from './store';

const TICK_MS = 5_000;

function log(message: string): void {
  console.log(`${new Date().toISOString()} ${message}`);
}

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Falta la variable ${name}`);
  return value;
}

async function main(): Promise<void> {
  const url = serverUrl(required('NETPULSE_URL'));
  const agent = new Agent(
    new ApiClient(url, required('NETPULSE_TOKEN')),
    await Store.open(process.env.NETPULSE_DATA_DIR ?? './data'),
    createCheckRunner(),
    log,
  );
  log(`Agente de NetPulse en marcha contra ${url}`);

  const onError = (error: unknown) => log(`Error inesperado: ${String(error)}`);
  const run = () => void agent.tick().catch(onError).then(exitIfStopped);
  const timer = setInterval(run, TICK_MS);

  function exitIfStopped() {
    if (!agent.stopped) return;
    clearInterval(timer);
    process.exitCode = 1;
  }
  // No hay nada que cerrar: cada ronda ya esta en disco, y lo que se quede a
  // medio enviar se reenvia al arrancar sin duplicarse.
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => process.exit(0));
  }
  run();
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
