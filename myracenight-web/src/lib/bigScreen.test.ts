import { describe, expect, it } from 'vitest';
import { nextRace, racesToOpen, stepsToStart } from './bigScreen';

const race = (raceNumber: number, status: any) => ({ raceNumber, status });

describe('big screen', () => {
  it('runs the races in order and stops after the last', () => {
    expect(nextRace([race(2, 'BETTING_OPEN'), race(1, 'COMPLETED'), race(3, 'BETTING_OPEN')])?.raceNumber).toBe(2);
    expect(nextRace([race(1, 'COMPLETED')])).toBeUndefined();
  });

  it('closes betting before a race starts, from whatever state it is in', () => {
    expect(stepsToStart('BETTING_OPEN')).toEqual(['close', 'start']);
    expect(stepsToStart('READY_TO_RACE')).toEqual(['open', 'close', 'start']);
    expect(stepsToStart('BETTING_CLOSED')).toEqual(['start']);
    expect(stepsToStart('IN_PROGRESS')).toEqual([]);
    expect(() => stepsToStart('READY_FOR_COMMENTARY')).toThrow('not ready');
  });

  it('opens betting only on races that are ready and not yet open', () => {
    const races = [race(1, 'READY_TO_RACE'), race(2, 'BETTING_OPEN'), race(3, 'SLOTS_INCOMPLETE'), race(4, 'READY_TO_RACE')];
    expect(racesToOpen(races).map((r) => r.raceNumber)).toEqual([1, 4]);
  });
});
