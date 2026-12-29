// Zustand store holding the live event state shared by the wallet, leaderboard
// and bet slip surfaces. All mutations delegate to the pure reducers in
// src/lib/live so the logic stays unit-testable without React.

import { create } from 'zustand';
import { LeaderboardRow, WalletUpdatePayload, BetSettledPayload } from '@/lib/live/types';
import {
  WalletState,
  initialWalletState,
  setBalance as walletSetBalance,
  applyWalletUpdate as walletApply,
  markSettling as walletMarkSettling,
  settleBet as walletSettleBet,
} from '@/lib/live/wallet';
import { rankRows, applyLeaderboardUpdate as mergeLeaderboard } from '@/lib/live/leaderboard';

interface LiveState extends WalletState {
  leaderboard: LeaderboardRow[];
  raceStatuses: Record<string, string>;
  /** Bumped on every bet:settled, so views know to refresh results. */
  settledCount: number;
  connected: boolean;
  usingFallback: boolean;

  // Wallet + settlement
  setBalance: (balance: number) => void;
  applyWalletUpdate: (payload: WalletUpdatePayload) => void;
  markSettling: (betIds: string[]) => void;
  settleBet: (payload: BetSettledPayload) => void;

  // Leaderboard
  setLeaderboard: (rows: LeaderboardRow[]) => void;
  applyLeaderboardUpdate: (update: LeaderboardRow | LeaderboardRow[]) => void;

  // Race status + connection
  setRaceStatus: (raceId: string, status: string) => void;
  setRaceStatuses: (statuses: Record<string, string>) => void;
  setConnected: (connected: boolean) => void;
  setUsingFallback: (usingFallback: boolean) => void;

  reset: () => void;
}

function walletSlice(state: LiveState): WalletState {
  return { balance: state.balance, settling: state.settling, settlingBets: state.settlingBets };
}

export const useLiveStore = create<LiveState>((set) => ({
  ...initialWalletState,
  leaderboard: [],
  raceStatuses: {},
  settledCount: 0,
  connected: false,
  usingFallback: false,

  setBalance: (balance) => set((s) => walletSetBalance(walletSlice(s), balance)),
  applyWalletUpdate: (payload) => set((s) => walletApply(walletSlice(s), payload)),
  markSettling: (betIds) => set((s) => walletMarkSettling(walletSlice(s), betIds)),
  settleBet: (payload) =>
    set((s) => ({
      ...walletSettleBet(walletSlice(s), payload),
      settledCount: s.settledCount + 1,
    })),

  setLeaderboard: (rows) => set({ leaderboard: rankRows(rows) }),
  applyLeaderboardUpdate: (update) =>
    set((s) => ({ leaderboard: mergeLeaderboard(s.leaderboard, update) })),

  setRaceStatus: (raceId, status) =>
    set((s) => ({ raceStatuses: { ...s.raceStatuses, [raceId]: status } })),
  // Keeps the same object when nothing changed, so polling causes no re-render.
  setRaceStatuses: (statuses) =>
    set((s) =>
      Object.entries(statuses).every(([id, status]) => s.raceStatuses[id] === status)
        ? s
        : { raceStatuses: { ...s.raceStatuses, ...statuses } },
    ),
  setConnected: (connected) => set({ connected }),
  setUsingFallback: (usingFallback) => set({ usingFallback }),

  reset: () =>
    set({
      ...initialWalletState,
      leaderboard: [],
      raceStatuses: {},
      settledCount: 0,
      connected: false,
      usingFallback: false,
    }),
}));
