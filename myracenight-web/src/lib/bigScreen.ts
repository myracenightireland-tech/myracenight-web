import { Race, RaceStatus } from '@/types';

export type Stage = 'idle' | 'opening' | 'buildup' | 'countdown' | 'race' | 'wrapup' | 'awards' | 'close';

/** The next race to run: the lowest numbered one that has not finished. */
export function nextRace<T extends Pick<Race, 'raceNumber' | 'status'>>(races: T[]): T | undefined {
  return [...races].sort((a, b) => a.raceNumber - b.raceNumber).find((r) => r.status !== 'COMPLETED');
}

/** What still has to happen, in order, before a race in this state is running. */
export function stepsToStart(status: RaceStatus): ('open' | 'close' | 'start')[] {
  switch (status) {
    case 'READY_TO_RACE':
      return ['open', 'close', 'start'];
    case 'BETTING_OPEN':
      return ['close', 'start'];
    case 'BETTING_CLOSED':
      return ['start'];
    case 'IN_PROGRESS':
    case 'COMPLETED':
      return [];
    default:
      throw new Error('This race is not ready yet. Generate its commentary first.');
  }
}

/** Races whose betting can be opened now: commentary made, not yet opened. */
export function racesToOpen<T extends Pick<Race, 'status'>>(races: T[]): T[] {
  return races.filter((r) => r.status === 'READY_TO_RACE');
}
