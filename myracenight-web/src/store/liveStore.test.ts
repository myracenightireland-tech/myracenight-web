import { describe, it, expect, beforeEach } from 'vitest';
import { useLiveStore } from './liveStore';

describe('live race statuses', () => {
  beforeEach(() => useLiveStore.getState().reset());

  it('merges a REST refresh over pushed statuses', () => {
    const s = useLiveStore.getState();
    s.setRaceStatus('r1', 'BETTING_OPEN');
    s.setRaceStatuses({ r1: 'COMPLETED', r2: 'BETTING_OPEN' });
    expect(useLiveStore.getState().raceStatuses).toEqual({ r1: 'COMPLETED', r2: 'BETTING_OPEN' });
  });

  it('keeps the same object when a poll changes nothing', () => {
    useLiveStore.getState().setRaceStatuses({ r1: 'BETTING_OPEN' });
    const before = useLiveStore.getState().raceStatuses;
    useLiveStore.getState().setRaceStatuses({ r1: 'BETTING_OPEN' });
    expect(useLiveStore.getState().raceStatuses).toBe(before);
  });

  it('counts settled bets so results refresh', () => {
    useLiveStore.getState().settleBet({ betId: 'b1' } as any);
    expect(useLiveStore.getState().settledCount).toBe(1);
  });
});
