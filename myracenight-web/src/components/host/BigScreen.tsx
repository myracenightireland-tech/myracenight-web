'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Clapperboard, Maximize, Play, Trophy, X } from 'lucide-react';
import RacePlayer from '@/components/race/RacePlayer';
import Silks from '@/components/silks/Silks';
import PresenterShow from '@/components/host/PresenterShow';
import AwardsPicker from '@/components/host/AwardsPicker';
import { api } from '@/lib/api';
import { nextRace, stepsToStart, Stage } from '@/lib/bigScreen';
import { PresenterSegment, SegmentRequest } from '@/lib/presenter';
import { Event, Horse, Race } from '@/types';

interface BigScreenProps {
  event: Event;
  initialRaces: Race[];
  initialHorses: Horse[];
  loadPresenter: (req: SegmentRequest) => Promise<PresenterSegment>;
  muted: boolean;
  onExit: () => void;
}

interface Standing {
  rank: number;
  userId: string;
  name: string;
  balance: number;
}

const COUNTDOWN_SECONDS = 20;

/**
 * The whole night on one full screen, for the venue telly. It waits on the
 * leaderboard; one click runs a race from start to finish by itself (hosts'
 * build up, last credits countdown, the race, wrap up) and comes back to the
 * leaderboard to wait for the next click. Nothing here needs a second window.
 */
export default function BigScreen({ event, initialRaces, initialHorses, loadPresenter, muted, onExit }: BigScreenProps) {
  const [races, setRaces] = useState(initialRaces);
  const [horses, setHorses] = useState(initialHorses);
  const [stage, setStage] = useState<Stage>('idle');
  const [raceId, setRaceId] = useState<string | null>(null);
  const [picks, setPicks] = useState<{ bestNameHorseId?: string; bestBackstoryHorseId?: string }>({});
  const [standings, setStandings] = useState<Standing[]>([]);
  const [seconds, setSeconds] = useState(COUNTDOWN_SECONDS);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const openingKey = `myracenight_opening_played_${event.id}`;
  const [openingPlayed, setOpeningPlayed] = useState(false);
  const finishing = useRef(false);

  const refresh = useCallback(async () => {
    const [r, h] = await Promise.all([api.getEventRaces(event.id), api.getEventHorses(event.id)]);
    setRaces(r);
    setHorses(h);
    return r;
  }, [event.id]);

  // Pick up where the night is if the page was reloaded mid race.
  useEffect(() => {
    try {
      setOpeningPlayed(sessionStorage.getItem(openingKey) === '1');
    } catch {
      /* private browsing: the opening is simply offered again */
    }
    refresh()
      .then((r) => {
        const running = r.find((x) => x.status === 'IN_PROGRESS');
        if (running) {
          setRaceId(running.id);
          setStage('race');
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Standings stay fresh while they are on the screen: payouts land a moment after a race.
  useEffect(() => {
    if (stage !== 'idle') return;
    let live = true;
    const load = () =>
      api
        .getLeaderboard(event.id, 8)
        .then((rows) => live && setStandings(rows))
        .catch(() => {});
    load();
    const timer = setInterval(load, 3000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [stage, event.id]);

  const race = races.find((r) => r.id === raceId);
  const upNext = nextRace(races);
  const allRun = races.length > 0 && !upNext;
  const lastRun = [...races].filter((r) => r.status === 'COMPLETED').sort((a, b) => b.raceNumber - a.raceNumber)[0];
  const runnersIn = (id?: string) =>
    horses
      .filter((h) => h.raceId === id)
      .sort((a, b) => (a.number ?? 99) - (b.number ?? 99));

  const fail = (message: string) => {
    setError(message);
    setStage('idle');
  };

  const startRace = (r: Race) => {
    setError('');
    setRaceId(r.id);
    setStage('buildup');
  };

  const playOpening = () => {
    setError('');
    setStage('opening');
    try {
      sessionStorage.setItem(openingKey, '1');
    } catch {
      /* ignore */
    }
    setOpeningPlayed(true);
  };

  /** Close betting and start the race, whatever state the race is in. */
  const beginRace = useCallback(async () => {
    if (!raceId || busy) return;
    setBusy(true);
    try {
      const fresh = (await refresh()).find((r) => r.id === raceId);
      if (!fresh) throw new Error('That race is no longer in this event');
      for (const step of stepsToStart(fresh.status)) {
        if (step === 'open') await api.startBetting(raceId);
        if (step === 'close') await api.closeBetting(raceId);
        if (step === 'start') await api.startRace(raceId);
      }
      await refresh();
      finishing.current = false;
      setStage(fresh.status === 'COMPLETED' ? 'wrapup' : 'race');
      loadPresenter({ type: 'WRAP_UP', raceId }).catch(() => {});
    } catch (e: any) {
      fail(e?.message || 'The race could not be started');
    } finally {
      setBusy(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [raceId, busy, refresh]);

  // The clock is reset before the countdown shows, so a finished one can never start a race early.
  const toCountdown = () => {
    if (stage !== 'buildup') return;
    setSeconds(COUNTDOWN_SECONDS);
    setStage('countdown');
  };

  // Last credits countdown.
  useEffect(() => {
    if (stage !== 'countdown') return;
    const timer = setInterval(() => setSeconds((s) => s - 1), 1000);
    return () => clearInterval(timer);
  }, [stage]);
  useEffect(() => {
    if (stage === 'countdown' && seconds <= 0) beginRace();
  }, [stage, seconds, beginRace]);

  /** The video ended (or the host pressed Finish): settle it and move on. Safe to call twice. */
  const finishRace = async () => {
    if (!raceId || finishing.current) return;
    finishing.current = true;
    try {
      await api.completeRace(raceId);
    } catch (e: any) {
      const now = (await refresh().catch(() => races)).find((r) => r.id === raceId);
      if (now?.status !== 'COMPLETED') {
        finishing.current = false;
        setError(e?.message || 'The race could not be settled. Press Finish Race to try again.');
        return;
      }
    }
    await refresh().catch(() => {});
    setStage('wrapup');
  };

  /** Hosts segment that moves on by itself, even if it could not be loaded. */
  const hosts = (req: SegmentRequest, then: () => void, videoUrl?: string) => (
    <PresenterShow
      key={`${req.type}:${req.raceId || ''}`}
      type={req.type}
      load={() =>
        loadPresenter(req).catch((e) => {
          setTimeout(then, 2500);
          throw e;
        })
      }
      videoUrl={videoUrl}
      horses={horses}
      muted={muted}
      onClose={then}
    />
  );

  const toggleFullScreen = () => {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    else document.documentElement.requestFullscreen?.().catch(() => {});
  };

  const exit = () => {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    onExit();
  };

  const card = (r: Race, big = false) => {
    const runners = runnersIn(r.id);
    return (
      <div className={`grid gap-x-6 gap-y-2 ${runners.length > 5 ? 'grid-cols-2' : 'grid-cols-1'}`}>
        {runners.map((h) => (
          <div key={h.id} className="flex items-center gap-3 bg-night-lighter/80 rounded-lg px-3 py-2 min-w-0">
            <span className="w-7 text-center text-xl font-bold tabular-nums">{h.number ?? '–'}</span>
            <Silks spec={h.silksSpec ?? null} size={big ? 44 : 38} />
            <span className="flex-1 min-w-0">
              <span className={`block font-semibold truncate ${big ? 'text-xl' : 'text-lg'}`}>{h.name}</span>
              <span className="block text-sm text-gray-400 truncate">{h.ownerName}</span>
            </span>
            {h.odds && <span className="text-gold font-bold text-lg">{h.odds}</span>}
          </div>
        ))}
      </div>
    );
  };

  const winner = lastRun && runnersIn(lastRun.id).find((h) => (h.finishPosition ?? h.finalPosition) === 1);

  return (
    <div data-testid="big-screen" data-stage={stage} className="fixed inset-0 z-[55] bg-gradient-to-br from-racing-green via-night to-racing-green-dark text-white overflow-hidden">
      {stage === 'idle' && (
        <div className="h-full flex flex-col p-8 gap-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="font-display text-2xl font-bold text-gold">MyRaceNight</p>
              <h1 className="font-display text-4xl xl:text-5xl font-bold">{event.name}</h1>
            </div>
            <div className="flex gap-2">
              <button onClick={toggleFullScreen} title="Full screen" className="p-3 bg-night/60 rounded-lg hover:bg-night-lighter">
                <Maximize className="w-5 h-5" />
              </button>
              <button onClick={exit} title="Back to host controls" className="p-3 bg-night/60 rounded-lg hover:bg-night-lighter">
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0 grid grid-cols-2 gap-8">
            <div className="bg-night/60 rounded-2xl p-6 flex flex-col min-h-0">
              <h2 className="text-2xl font-bold flex items-center gap-2 mb-4">
                <Trophy className="w-7 h-7 text-gold" /> {allRun ? 'Final leaderboard' : 'Leaderboard'}
              </h2>
              <div className="flex-1 min-h-0 overflow-hidden space-y-2" data-testid="big-screen-standings">
                {standings.map((s, i) => (
                  <div key={s.userId} className={`flex items-center justify-between rounded-lg px-4 py-2 ${i === 0 ? 'bg-gold/20 border border-gold/40' : 'bg-night-lighter/80'}`}>
                    <span className="flex items-center gap-3 min-w-0">
                      <span className={`w-8 h-8 rounded-full flex items-center justify-center font-bold ${i === 0 ? 'bg-gold text-night' : 'bg-night text-gray-300'}`}>{i + 1}</span>
                      <span className="text-xl font-semibold truncate">{s.name}</span>
                    </span>
                    <span className="text-xl font-bold text-gold tabular-nums">{Math.round(s.balance).toLocaleString('en-IE')}</span>
                  </div>
                ))}
                {!standings.length && <p className="text-gray-400 text-lg">Standings appear once guests have their credits.</p>}
              </div>
              {lastRun && winner && (
                <p className="mt-4 text-lg text-gray-200">
                  Race {lastRun.raceNumber} winner: <span className="font-bold text-gold">{winner.name}</span> ({winner.ownerName})
                </p>
              )}
            </div>

            <div className="bg-night/60 rounded-2xl p-6 flex flex-col min-h-0">
              {upNext ? (
                <>
                  <p className="text-gold font-semibold text-lg">Next up, credits open now</p>
                  <h2 className="text-2xl xl:text-3xl font-bold mb-4">
                    Race {upNext.raceNumber}: {upNext.name}
                  </h2>
                  <div className="flex-1 min-h-0 overflow-hidden">{card(upNext)}</div>
                </>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center text-center">
                  <Trophy className="w-20 h-20 text-gold mb-4" />
                  <h2 className="text-4xl font-display font-bold">That&apos;s the racing done</h2>
                  <p className="text-xl text-gray-300 mt-2">Awards coming up</p>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center justify-center gap-4">
            {error && <p data-testid="big-screen-error" className="text-red-300 mr-4">{error}</p>}
            {upNext && !openingPlayed && upNext.raceNumber === 1 && (
              <button onClick={playOpening} className="px-8 py-4 rounded-xl bg-gold text-night text-xl font-bold hover:bg-gold-light flex items-center gap-2">
                <Clapperboard className="w-6 h-6" /> Play Opening
              </button>
            )}
            {upNext && (
              <button
                onClick={() => startRace(upNext)}
                className={`px-8 py-4 rounded-xl text-xl font-bold flex items-center gap-2 ${!openingPlayed && upNext.raceNumber === 1 ? 'bg-night-lighter hover:bg-white/10' : 'bg-gold text-night hover:bg-gold-light'}`}
              >
                <Play className="w-6 h-6" /> Start Race {upNext.raceNumber}
              </button>
            )}
            {allRun && (
              <button onClick={() => setStage('awards')} className="px-8 py-4 rounded-xl bg-gold text-night text-xl font-bold hover:bg-gold-light flex items-center gap-2">
                <Trophy className="w-6 h-6" /> Awards
              </button>
            )}
          </div>
        </div>
      )}

      {stage === 'countdown' && race && (
        <div className="h-full flex flex-col items-center p-8 gap-6">
          <p className="text-gold text-2xl font-semibold">Last chance to place your credits</p>
          <h1 className="font-display text-4xl xl:text-6xl font-bold text-center">
            Race {race.raceNumber}: {race.name}
          </h1>
          <p data-testid="big-screen-countdown" className="font-display text-7xl xl:text-8xl font-bold text-gold tabular-nums">
            {Math.max(seconds, 0)}
          </p>
          <div className="w-full max-w-6xl flex-1 min-h-0 overflow-hidden">{card(race, true)}</div>
          <button onClick={beginRace} disabled={busy} className="px-6 py-3 rounded-xl bg-night-lighter hover:bg-white/10 text-lg font-bold disabled:opacity-50">
            Start now
          </button>
        </div>
      )}

      {stage === 'race' && race && (
        <div className="h-full flex flex-col bg-black">
          <div className="flex items-center justify-between px-6 py-3 bg-night">
            <h1 data-testid="big-screen-race-title" className="font-display text-2xl xl:text-4xl font-bold truncate">
              <span className="text-gold">Race {race.raceNumber}</span> {race.name}
            </h1>
            <div className="flex items-center gap-3 flex-shrink-0">
              {error && <span className="text-red-300 text-sm">{error}</span>}
              <button onClick={finishRace} className="px-3 py-2 rounded-lg bg-night-lighter text-sm text-gray-300 hover:bg-white/10" title="Use if the video does not finish by itself">
                Finish Race
              </button>
            </div>
          </div>
          <div className="flex-1 min-h-0">
            <RacePlayer race={race} onFinish={finishRace} bigScreen />
          </div>
          <div
            data-testid="big-screen-runners"
            className="grid gap-1 px-2 py-2 bg-night"
            style={{ gridTemplateColumns: `repeat(${Math.max(runnersIn(race.id).length, 1)}, minmax(0, 1fr))` }}
          >
            {runnersIn(race.id).map((h) => (
              <div key={h.id} className="flex flex-col items-center text-center bg-night-lighter rounded-lg px-1 py-1.5 min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xl font-bold tabular-nums">{h.number ?? '–'}</span>
                  <Silks spec={h.silksSpec ?? null} size={44} />
                </div>
                <span className="w-full text-sm xl:text-base font-semibold leading-tight line-clamp-2 break-words">{h.name}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {stage === 'opening' && hosts({ type: 'INTRO' }, () => setStage('idle'))}
      {stage === 'buildup' && race && hosts({ type: 'BUILD_UP', raceId: race.id }, toCountdown)}
      {stage === 'wrapup' && race && hosts({ type: 'WRAP_UP', raceId: race.id }, () => setStage('idle'), race.videoUrl)}
      {stage === 'close' && hosts({ type: 'CLOSE', ...picks }, () => setStage('idle'), races[races.length - 1]?.videoUrl)}
      {stage === 'awards' && (
        <AwardsPicker
          horses={horses}
          onClose={() => setStage('idle')}
          onPlay={(chosen) => {
            setPicks(chosen);
            setStage('close');
          }}
        />
      )}
    </div>
  );
}
