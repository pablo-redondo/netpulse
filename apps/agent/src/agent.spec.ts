import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AgentConfig, AgentRound } from '@netpulse/shared-types';
import { Agent } from './agent';
import { RejectedError, UnauthorizedError } from './api-client';
import { serverUrl } from './server-url';
import { Store } from './store';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const START = Date.parse('2026-12-22T10:00:00Z');

const CONFIG: AgentConfig = {
  probe: { id: 'p', name: 'Casa' },
  checkIntervalMs: 5 * MINUTE,
  heartbeatIntervalMs: HOUR,
  services: ['a', 'b'].map((id) => ({
    id,
    name: id,
    type: 'HTTP',
    target: id,
    expectedContent: null,
  })),
};

describe('Agent', () => {
  let directory: string;
  let now: number;
  let down: Set<string>;
  let sent: AgentRound[][];
  let getConfig: jest.Mock;
  let sendRounds: jest.Mock;
  let agent: Agent;
  let store: Store;

  const boot = async () => {
    store = await Store.open(directory);
    agent = new Agent(
      { getConfig, sendRounds },
      store,
      {
        execute: ({ target }) =>
          Promise.resolve({
            success: !down.has(target),
            latencyMs: 1,
            statusCode: null,
            errorMessage: null,
          }),
      },
      () => {},
      () => now,
    );
  };

  /** Avanza el reloj de cinco en cinco minutos, con un tick en cada uno. */
  const advance = async (minutes: number) => {
    for (let i = 0; i < minutes / 5; i++) {
      now += 5 * MINUTE;
      await agent.tick();
    }
  };

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'netpulse-agent-'));
    now = START;
    down = new Set();
    sent = [];
    getConfig = jest.fn().mockResolvedValue(CONFIG);
    sendRounds = jest.fn((rounds: AgentRound[]) => {
      sent.push(rounds);
      return Promise.resolve({ accepted: 0, duplicates: 0, ignored: 0 });
    });
    await boot();
  });

  afterEach(() => rm(directory, { recursive: true, force: true }));

  it('mide al arrancar y se presenta al momento', async () => {
    await agent.tick();
    expect(sent.flat()).toHaveLength(1);
    expect(store.pendingCount).toBe(0);
  });

  it('no mide dos veces en el mismo intervalo', async () => {
    await agent.tick();
    now += MINUTE;
    await agent.tick();
    expect(sent.flat()).toHaveLength(1);
    expect(store.pendingCount).toBe(0);
  });

  it('sin novedades guarda silencio hasta la hora en punto', async () => {
    await agent.tick();
    await advance(55);
    expect(sendRounds).toHaveBeenCalledTimes(1);
    expect(store.pendingCount).toBe(11);

    await advance(5);
    // Las doce rondas de la hora, sin perder ninguna.
    expect(sent.slice(1).flat()).toHaveLength(12);
    expect(store.pendingCount).toBe(0);
  });

  it('avisa al momento de una caida y de su recuperacion', async () => {
    await agent.tick();
    await advance(10);
    down.add('a');
    await advance(5);
    expect(sendRounds).toHaveBeenCalledTimes(2);
    expect(sent[1].at(-1)?.checks[0].success).toBe(false);

    await advance(10); // sigue caido: no es novedad
    expect(sendRounds).toHaveBeenCalledTimes(2);

    down.clear();
    await advance(5);
    expect(sendRounds).toHaveBeenCalledTimes(3);
  });

  it('con el servidor caido sigue midiendo y luego lo entrega todo en orden', async () => {
    await agent.tick();
    sendRounds.mockRejectedValue(new Error('ECONNREFUSED'));
    down.add('a');
    await advance(60);
    expect(store.pendingCount).toBe(12);

    sendRounds.mockImplementation((rounds: AgentRound[]) => {
      sent.push(rounds);
      return Promise.resolve({ accepted: 0, duplicates: 0, ignored: 0 });
    });
    await advance(20);
    expect(sent.flat().length).toBeGreaterThanOrEqual(13);
    await advance(40);
    expect(store.pendingCount).toBe(0);
    expect(sent.flat()).toHaveLength(25);
    const times = sent.flat().map((round) => round.measuredAt);
    expect(times).toEqual([...times].sort());
    expect(new Set(times).size).toBe(times.length);
  });

  it('espacia los reintentos en vez de insistir en cada tick', async () => {
    sendRounds.mockRejectedValue(new Error('ECONNREFUSED'));
    for (let i = 0; i < 120; i++) {
      await agent.tick();
      now += 5_000;
    }
    // 10 minutos: esperas de ~30 s, 1, 2, 4 y 8 min.
    expect(sendRounds.mock.calls.length).toBeLessThanOrEqual(6);
  });

  it('tras un reinicio conserva lo pendiente y mide sin servidor', async () => {
    await agent.tick();
    await advance(15);
    expect(store.pendingCount).toBe(3);

    getConfig.mockRejectedValue(new Error('caido'));
    sendRounds.mockRejectedValue(new Error('caido'));
    await boot();
    await advance(5);
    expect(store.pendingCount).toBe(4);
  });

  it('descarta un lote que el servidor no entiende en vez de atascarse', async () => {
    sendRounds.mockRejectedValueOnce(new RejectedError('400'));
    await agent.tick();
    expect(store.pendingCount).toBe(0);
  });

  it('con el token revocado se detiene sin perder los datos', async () => {
    await agent.tick();
    down.add('a');
    sendRounds.mockRejectedValue(new UnauthorizedError('401'));
    await advance(5);
    expect(agent.stopped).toBe(true);
    expect(store.pendingCount).toBe(1);

    await advance(30);
    expect(sendRounds).toHaveBeenCalledTimes(2);
  });

  it('un servidor lento en despertar no acumula peticiones', async () => {
    getConfig.mockReturnValue(new Promise(() => {}));
    void agent.tick();
    void agent.tick();
    void agent.tick();
    await Promise.resolve();
    expect(getConfig).toHaveBeenCalledTimes(1);
  });

  it('un estado corrupto se aparta y no impide arrancar', async () => {
    await writeFile(join(directory, 'state.json'), '{"pend');
    await boot();
    expect(store.pendingCount).toBe(0);
    expect(await readFile(join(directory, 'state.json.corrupto'), 'utf8')).toBe(
      '{"pend',
    );
  });
});

describe('serverUrl', () => {
  it('exige https salvo en local', () => {
    expect(serverUrl('https://api.test/')).toBe('https://api.test');
    expect(serverUrl('http://localhost:3001')).toBe('http://localhost:3001');
    expect(() => serverUrl('http://api.test')).toThrow('https');
  });
});
