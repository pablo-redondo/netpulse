import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { AgentConfig, AgentRound } from '@netpulse/shared-types';

/** Una semana a una ronda cada cinco minutos: lo mismo que acepta el servidor. */
const MAX_PENDING_ROUNDS = 2016;

interface State {
  config: AgentConfig | null;
  pending: AgentRound[];
}

/**
 * Lo que el agente no puede perder si se reinicia: las rondas sin entregar y la
 * ultima configuracion, que le permite seguir midiendo con el servidor caido.
 */
export class Store {
  private state: State = { config: null, pending: [] };
  private writing: Promise<void> = Promise.resolve();

  private constructor(private readonly file: string) {}

  static async open(directory: string): Promise<Store> {
    await mkdir(directory, { recursive: true });
    const store = new Store(join(directory, 'state.json'));
    try {
      store.state = JSON.parse(await readFile(store.file, 'utf8')) as State;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        // Un fichero ilegible no debe impedir arrancar, pero se aparta en vez
        // de machacarlo por si se puede rescatar.
        await rename(store.file, `${store.file}.corrupto`);
      }
    }
    return store;
  }

  get config(): AgentConfig | null {
    return this.state.config;
  }

  get pendingCount(): number {
    return this.state.pending.length;
  }

  setConfig(config: AgentConfig): Promise<void> {
    this.state.config = config;
    return this.save();
  }

  /** Si no cabe, se pierden las mas antiguas. */
  add(round: AgentRound): Promise<void> {
    this.state.pending = [...this.state.pending, round].slice(
      -MAX_PENDING_ROUNDS,
    );
    return this.save();
  }

  oldest(count: number): AgentRound[] {
    return this.state.pending.slice(0, count);
  }

  /** Por id y no por posicion: mientras se enviaban ha podido entrar otra. */
  remove(rounds: AgentRound[]): Promise<void> {
    const ids = new Set(rounds.map((round) => round.id));
    this.state.pending = this.state.pending.filter(({ id }) => !ids.has(id));
    return this.save();
  }

  // Escribe en un temporal y renombra: un corte de luz a mitad deja el fichero
  // anterior entero. Las escrituras van en fila para que no se crucen.
  private save(): Promise<void> {
    this.writing = this.writing
      .catch(() => undefined)
      .then(async () => {
        const temporary = `${this.file}.tmp`;
        await writeFile(temporary, JSON.stringify(this.state), { mode: 0o600 });
        await rename(temporary, this.file);
      });
    return this.writing;
  }
}
