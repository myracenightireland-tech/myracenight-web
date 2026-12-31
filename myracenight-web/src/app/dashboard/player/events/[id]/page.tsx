'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter, useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Calendar, MapPin, Trophy, Plus, ChevronRight, Lock, Clock, Play, CheckCircle, Sparkles, AlertCircle, RefreshCw, ChevronDown, ChevronUp } from 'lucide-react';
import { Card, Button, Spinner, Badge } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';
import { Event, Race, Horse, Ticket as TicketType, Bet } from '@/types';
import { useLiveEvent } from '@/hooks/useLiveEvent';
import { useLiveStore } from '@/store/liveStore';
import LiveWalletWidget from '@/components/live/LiveWalletWidget';
import LiveLeaderboard from '@/components/live/LiveLeaderboard';
import RaceBetSlip from '@/components/live/RaceBetSlip';
import RacePlayer from '@/components/race/RacePlayer';
import RunnerRow from '@/components/racecard/RunnerRow';
import Racecard from '@/components/racecard/Racecard';
import FieldStrip from '@/components/racecard/FieldStrip';
import RaceResultsPanel from '@/components/results/RaceResultsPanel';
import BetSlipHistory from '@/components/bets/BetSlipHistory';

export default function PlayerEventPage() {
  const params = useParams();
  const eventId = params.id as string;
  const router = useRouter();
  const { user, isAuthenticated } = useAuth();
  
  const [event, setEvent] = useState<Event | null>(null);
  const [ticket, setTicket] = useState<TicketType | null>(null);
  const [races, setRaces] = useState<Race[]>([]);
  const [horses, setHorses] = useState<Horse[]>([]);
  const [credits, setCredits] = useState<number>(0);
  const [myBets, setMyBets] = useState<Bet[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [watchingRace, setWatchingRace] = useState<Race | null>(null);
  const [activeTab, setActiveTab] = useState<'races' | 'results' | 'mybets'>('races');
  const [expandedMyHorseId, setExpandedMyHorseId] = useState<string | null>(null);
  // Races the guest has opened or closed by hand; until they touch one, the next race to run is open.
  const [raceOpen, setRaceOpen] = useState<Record<string, boolean>>({});
  const [topUpInfo, setTopUpInfo] = useState<{ available: boolean; hasUsed: boolean; topUpAmount: number; topUpPrice: number } | null>(null);

  // Live wallet balance (falls back to the last REST-loaded credits value).
  const liveBalance = useLiveStore((s) => s.balance);
  const walletBalance = liveBalance ?? credits;

  // Live race statuses pushed over the existing race:status socket handler
  // (falls back to the REST-loaded status).
  const raceStatuses = useLiveStore((s) => s.raceStatuses);
  const liveRaceStatus = (race: Race) => (raceStatuses[race.id] as Race['status']) || race.status;

  // Derived, so it is right even when the user loads after the horses do.
  const myHorses = user?.id ? horses.filter((h) => h.userId === user.id) : [];

  // Viewer's staked credits / payouts per horse for a race (racecard slots).
  const stakesForRace = (raceId: string) =>
    myBets
      .filter((b) => b.raceId === raceId)
      .reduce<Record<string, number>>((acc, b) => {
        acc[b.horseId] = (acc[b.horseId] || 0) + b.amount;
        return acc;
      }, {});
  const payoutsForRace = (raceId: string) =>
    myBets
      .filter((b) => b.raceId === raceId && b.status === 'WON')
      .reduce<Record<string, number>>((acc, b) => {
        acc[b.horseId] =
          (acc[b.horseId] || 0) + ((b as any).actualReturn || b.potentialWinnings || 0);
        return acc;
      }, {});

  // Keep a ref to the latest bets so the realtime hook can resolve which bets
  // are still pending when a race completes (to show the "settling…" state).
  const myBetsRef = useRef<Bet[]>([]);
  myBetsRef.current = myBets;
  const resolvePendingBetIds = useCallback(
    (raceId: string) =>
      myBetsRef.current.filter((b) => b.raceId === raceId && b.status === 'PENDING').map((b) => b.id),
    []
  );

  // REALTIME: single shared socket joining event + user rooms, REST
  // reconciliation on (re)connect, and REST polling fallback if the socket is down.
  useLiveEvent({
    eventId,
    userId: user?.id,
    initialBalance: credits,
    resolvePendingBetIds,
  });

  useEffect(() => {
    if (!isAuthenticated) { router.push('/auth/login'); return; }
    loadEventData();
  }, [eventId, isAuthenticated, router]);

  const loadEventData = async () => {
    try {
      const eventData = await api.getEvent(eventId);
      setEvent(eventData);

      const tickets = await api.getMyTickets();
      const myTicket = tickets.find((t: TicketType) => t.eventId === eventId);
      if (!myTicket) { setError('You do not have a ticket for this event'); setIsLoading(false); return; }
      setTicket(myTicket);

      try { const racesData = await api.getEventRaces(eventId); setRaces(racesData); } catch (err) { console.log('Races not available yet'); }
      try {
        const horsesData = await api.getEventHorses(eventId);
        setHorses(horsesData);
      } catch (err) { console.log('Horses not available yet'); }
      try { await api.initializeCredits(eventId); } catch (err) { console.log('Credits already initialized'); }
      try { const creditsData = await api.getMyBalance(eventId); setCredits(creditsData.balance || myTicket.startingCredits || 0); } catch (err) { setCredits(myTicket.startingCredits || 0); }
      try { setTopUpInfo(await api.getTopUpInfo(eventId)); } catch (err) { console.log('Top-up not available'); }
      try { const betsData = await api.getMyBets(eventId); setMyBets(betsData); } catch (err) { console.log('No bets yet'); }
    } catch (err: any) { setError(err.message || 'Failed to load event'); }
    finally { setIsLoading(false); }
  };

  // When a race changes state or a bet settles, quietly refresh what the cards
  // are built from (odds, results, payouts). Failures keep what is on screen.
  const settledCount = useLiveStore((s) => s.settledCount);
  useEffect(() => {
    if (Object.keys(raceStatuses).length === 0 && settledCount === 0) return;
    const t = setTimeout(async () => {
      const [racesRes, horsesRes, betsRes] = await Promise.allSettled([
        api.getEventRaces(eventId),
        api.getEventHorses(eventId),
        api.getMyBets(eventId),
      ]);
      if (racesRes.status === 'fulfilled') setRaces(racesRes.value);
      if (horsesRes.status === 'fulfilled') setHorses(horsesRes.value);
      if (betsRes.status === 'fulfilled') setMyBets(betsRes.value);
    }, 400);
    return () => clearTimeout(t);
  }, [eventId, raceStatuses, settledCount]);

  const handleBetPlaced = () => { loadEventData(); };

  const handleTopUp = async () => {
    if (!topUpInfo?.available) return;
    const confirmed = confirm(`Top up ${topUpInfo.topUpAmount.toLocaleString()} credits for €${topUpInfo.topUpPrice.toFixed(2)}?\n\nThis is a one-time offer per event.`);
    if (!confirmed) return;
    try {
      const result = await api.processTopUp(eventId);
      if (result.success) { alert(result.message || 'Top-up successful!'); loadEventData(); }
      else { alert(result.message || 'Failed to process top-up'); }
    } catch (err: any) { alert(err.message || 'Failed to process top-up. Please try again.'); }
  };

  const getRaceStatusBadge = (status: Race['status']) => {
    switch (status) {
      case 'BETTING_OPEN': return <Badge className="bg-green-500">Betting Open</Badge>;
      case 'BETTING_CLOSED': return <Badge className="bg-yellow-500">Betting Closed</Badge>;
      case 'IN_PROGRESS': return <Badge className="bg-red-500">Racing!</Badge>;
      case 'COMPLETED': return <Badge className="bg-gray-500">Completed</Badge>;
      case 'READY_TO_RACE': return <Badge className="bg-blue-500">Ready</Badge>;
      default: return <Badge className="bg-gray-600">Upcoming</Badge>;
    }
  };

  const canBetOnRace = (race: Race) => liveRaceStatus(race) === 'BETTING_OPEN';

  if (isLoading) return <div className="min-h-screen bg-racing-black flex items-center justify-center"><Spinner size="lg" /></div>;

  if (error || !event || !ticket) {
    return (
      <div className="min-h-screen bg-racing-black flex items-center justify-center">
        <Card className="max-w-md text-center"><AlertCircle className="w-12 h-12 text-red-500 mx-auto mb-4" /><h2 className="text-xl font-bold mb-2">Access Denied</h2><p className="text-gray-400 mb-4">{error || 'You need a ticket to view this event.'}</p><Link href="/dashboard/player"><Button>Back to Dashboard</Button></Link></Card>
      </div>
    );
  }

  const canSubmitHorses = new Date(event.horseDeadline) > new Date();
  
  // Show races if:
  // 1. Event status is RACECARD_PUBLISHED or LIVE, OR
  // 2. Test mode is active (event.isTestMode), OR  
  // 3. Any race has been activated (status is not PENDING/SCHEDULED/READY_TO_RACE)
  // 4. The event has races and at least one has BETTING_OPEN status
  const hasActiveBetting = races.length > 0 && races.some(r => 
    r.status === 'BETTING_OPEN' || 
    r.status === 'BETTING_CLOSED' || 
    r.status === 'IN_PROGRESS' || 
    r.status === 'COMPLETED'
  );
  
  // Also consider it published if we have races loaded (for test mode scenarios)
  const racecardPublished = 
    event.status === 'RACECARD_PUBLISHED' || 
    event.status === 'LIVE' || 
    event.isTestMode === true || 
    hasActiveBetting ||
    (races.length > 0 && event.status === 'PUBLISHED'); // Show races if event is published and has races

  return (
    <div className="min-h-screen bg-racing-black">
      <div className="bg-racing-black/80 border-b border-gray-800 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 py-4 flex items-center justify-between">
          <Link href="/dashboard/player" className="flex items-center gap-2 text-gray-400 hover:text-white"><ArrowLeft className="w-5 h-5" />My Events</Link>
          <button onClick={loadEventData} className="flex items-center gap-2 text-gray-400 hover:text-white"><RefreshCw className="w-5 h-5" />Refresh</button>
        </div>
      </div>

      {watchingRace && (
        <div className="fixed inset-0 bg-black/95 flex items-center justify-center z-50 p-2 sm:p-4">
          <div className="w-full max-w-4xl h-full sm:h-auto flex flex-col">
            <div className="flex justify-between items-center mb-2 sm:mb-4 p-2">
              <h2 className="text-lg sm:text-xl font-bold">{watchingRace.name}</h2>
              <button
                onClick={() => setWatchingRace(null)}
                className="p-3 hover:bg-white/10 rounded-lg min-h-[44px] min-w-[44px] flex items-center justify-center"
              >
                ✕
              </button>
            </div>
            <div className="flex-1 overflow-hidden">
              <RacePlayer race={watchingRace} onFinish={() => setWatchingRace(null)} />
              {/* FIELD STRIP — runners under the video while the race runs */}
              <FieldStrip
                runners={horses.filter(
                  (h) => h.raceId === watchingRace.id || h.raceNumber === watchingRace.raceNumber,
                )}
                myHorseId={
                  horses.find(
                    (h) =>
                      (h.raceId === watchingRace.id || h.raceNumber === watchingRace.raceNumber) &&
                      h.userId === user?.id,
                  )?.id
                }
                className="mt-2"
              />
            </div>
          </div>
        </div>
      )}

      <div className="max-w-4xl mx-auto px-4 py-8">
        <div className="mb-8">
          <div className="flex items-start justify-between mb-4">
            <div>
              <h1 className="text-2xl font-bold text-white mb-2">{event.name}</h1>
              <div className="flex items-center gap-4 text-gray-400">
                <div className="flex items-center gap-2"><Calendar className="w-4 h-4" /><span>{new Date(event.eventDate).toLocaleDateString('en-IE', { weekday: 'short', day: 'numeric', month: 'short' })}</span></div>
                <div className="flex items-center gap-2"><MapPin className="w-4 h-4" /><span>{event.venue}</span></div>
              </div>
            </div>
            {event.status === 'LIVE' && <Badge className="bg-red-500 text-lg px-4 py-2">LIVE</Badge>}
          </div>

          {/* LIVE WALLET — updates instantly on wallet:update, shows "settling…" during async settlement */}
          <LiveWalletWidget />
          {topUpInfo?.available && (
            <div className="mt-2 text-right">
              <Button size="sm" variant="secondary" onClick={handleTopUp} leftIcon={<Plus className="w-4 h-4" />}>
                Top up {topUpInfo.topUpAmount.toLocaleString()} credits — €{topUpInfo.topUpPrice.toFixed(2)}
              </Button>
            </div>
          )}
          {topUpInfo?.hasUsed && (
            <p className="text-gray-500 text-xs mt-2 text-right">✓ Top-up already used</p>
          )}
          <p className="text-gray-500 text-sm mt-2 text-right">
            Ticket Status: <span className="text-green-400 font-semibold capitalize">{ticket.status?.toLowerCase()}</span>
          </p>
        </div>

        {/* LIVE LEADERBOARD — ranked standings that reorder on leaderboard:update */}
        <div className="mb-8">
          <LiveLeaderboard currentUserId={user?.id} />
        </div>

        <div className="grid grid-cols-2 gap-4 mb-8">
          {canSubmitHorses ? (
            <Link href={`/events/${event.slug}/horses/submit`}>
              <Card className="hover:border-gold/50 transition-all cursor-pointer h-full">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 bg-gold/20 rounded-full flex items-center justify-center"><Plus className="w-6 h-6 text-gold" /></div>
                  <div><h3 className="text-white font-semibold">Submit a Horse</h3><p className="text-gray-400 text-sm">Deadline: {new Date(event.horseDeadline).toLocaleDateString()}</p></div>
                </div>
              </Card>
            </Link>
          ) : (
            <Card className="opacity-50">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 bg-gray-700 rounded-full flex items-center justify-center"><Lock className="w-6 h-6 text-gray-500" /></div>
                <div><h3 className="text-gray-400 font-semibold">Horse Submission Closed</h3><p className="text-gray-500 text-sm">Deadline has passed</p></div>
              </div>
            </Card>
          )}
          <Card className="hover:border-gold/50 transition-all">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 bg-blue-500/20 rounded-full flex items-center justify-center"><Trophy className="w-6 h-6 text-blue-400" /></div>
              <div><h3 className="text-white font-semibold">{event.numberOfRaces} Races</h3><p className="text-gray-400 text-sm">{racecardPublished ? 'Racecard available' : 'Coming soon'}</p></div>
            </div>
          </Card>
        </div>

        {/* Tabs: live racecard / results / bet history */}
        <div className="flex gap-2 mb-6 border-b border-gray-800">
          {([
            ['races', 'Races'],
            ['results', 'Results'],
            ['mybets', 'My Bets'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setActiveTab(key)}
              className={`px-4 py-2 font-semibold text-sm rounded-t-lg transition ${
                activeTab === key
                  ? 'bg-gold text-night'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {activeTab === 'results' && (
          <div className="mb-8">
            <RaceResultsPanel eventId={eventId} />
          </div>
        )}

        {activeTab === 'mybets' && (
          <div className="mb-8">
            <BetSlipHistory eventId={eventId} scope="mine" emptyText="You haven't placed any bets in this event yet" />
          </div>
        )}

        <div className={activeTab === 'races' ? 'mb-8' : 'hidden'}>
          <h2 className="text-xl font-semibold text-white mb-4 flex items-center gap-2"><Sparkles className="w-5 h-5 text-gold" />My Horses ({myHorses.length})</h2>
          {myHorses.length === 0 ? (
            <Card className="text-center py-8">
              <p className="text-gray-400 mb-4">You haven't submitted any horses yet</p>
              {canSubmitHorses && <Link href={`/events/${event.slug}/horses/submit`}><Button><Plus className="w-5 h-5 mr-2" />Submit Your First Horse</Button></Link>}
            </Card>
          ) : (
            <div className="space-y-3">
              {myHorses.map((horse) => (
                <div key={horse.id} className="flex items-start gap-2">
                  <div className="flex-1 min-w-0">
                    <RunnerRow
                      runner={horse}
                      state="pre"
                      isMine
                      expanded={expandedMyHorseId === horse.id}
                      onToggle={() => setExpandedMyHorseId(expandedMyHorseId === horse.id ? null : horse.id)}
                    />
                  </div>
                  <div className="flex flex-col items-end gap-1 pt-2">
                    <Badge className={horse.approvalStatus === 'APPROVED' ? 'bg-green-500' : horse.approvalStatus === 'PENDING' ? 'bg-yellow-500' : horse.approvalStatus === 'FLAGGED' ? 'bg-orange-500' : 'bg-red-500'}>{horse.approvalStatus}</Badge>
                    <span className="text-gray-500 text-xs whitespace-nowrap">{(() => {
                      const number = races.find((r) => r.id === horse.raceId)?.raceNumber || horse.raceNumber;
                      return number ? `Race ${number}` : 'Race TBD';
                    })()}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className={activeTab === 'races' ? 'mb-8' : 'hidden'}>
          <h2 className="text-xl font-semibold text-white mb-4 flex items-center gap-2"><Trophy className="w-5 h-5 text-gold" />Races</h2>
          {!racecardPublished ? (
            <Card className="text-center py-8"><Clock className="w-12 h-12 text-gray-600 mx-auto mb-4" /><h3 className="text-lg font-semibold text-white mb-2">Racecard Coming Soon</h3><p className="text-gray-400">The host is preparing the racecard. Check back soon!</p></Card>
          ) : races.length === 0 ? (
            <Card className="text-center py-8"><p className="text-gray-400">No races available yet</p></Card>
          ) : (
            <div className="space-y-4">
              {races.map((race) => {
                const raceHorses = horses.filter(h => h.raceId === race.id || h.raceNumber === race.raceNumber);
                const status = liveRaceStatus(race);
                const raceBets = myBets.filter((b) => b.raceId === race.id);
                const raceWinnings = Object.values(payoutsForRace(race.id)).reduce((sum, n) => sum + n, 0);
                const winner = raceHorses.find((h) => h.finalPosition === 1);
                const myRaceHorseIds = raceHorses.filter(h => h.userId === user?.id).map(h => h.id);
                const myRaceHorses = raceHorses.filter(h => h.userId === user?.id);
                const staked = raceBets.reduce((sum, b) => sum + b.amount, 0);
                const upNext = races.find((r) => liveRaceStatus(r) !== 'COMPLETED');
                const open = status === 'IN_PROGRESS' || (raceOpen[race.id] ?? upNext?.id === race.id);
                return (
                  <Card key={race.id} className={canBetOnRace(race) ? 'border-green-500/30' : ''}>
                    <button
                      type="button"
                      data-testid="race-toggle"
                      aria-expanded={open}
                      onClick={() => setRaceOpen((current) => ({ ...current, [race.id]: !open }))}
                      className={`w-full flex items-start justify-between gap-3 text-left ${open ? 'mb-4' : ''}`}
                    >
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 mb-1"><span className="text-lg font-semibold text-white">Race {race.raceNumber}: {race.name || `Race ${race.raceNumber}`}</span>{getRaceStatusBadge(status)}</span>
                        <span className="block text-gray-400 text-sm">
                          {raceHorses.length} runners{race.sponsorName ? ` · Sponsored by ${race.sponsorName}` : ''}
                        </span>
                        {myRaceHorses.length > 0 && <span className="block text-gold text-sm">Your horse: {myRaceHorses.map((h) => h.name).join(', ')}</span>}
                        {staked > 0 && <span className="block text-sm text-gray-300">Your credits on this race: <span className="text-gold font-bold">{staked.toLocaleString()}</span></span>}
                      </span>
                      {open ? <ChevronUp className="w-5 h-5 text-gray-400 flex-shrink-0 mt-1" /> : <ChevronDown className="w-5 h-5 text-gray-400 flex-shrink-0 mt-1" />}
                    </button>
                    {open && (
                    <>
                    {/* RACECARD — collapsed runner rows (silks + number); the
                        strip shows while the race runs, the post card after
                        settlement. During BETTING_OPEN the bet slip below
                        renders the same rows with odds + Bet. */}
                    {raceHorses.length > 0 && status === 'IN_PROGRESS' && (
                      <div className="border-t border-gray-700 pt-4">
                        <FieldStrip
                          runners={raceHorses}
                          myHorseId={myRaceHorseIds[0]}
                        />
                      </div>
                    )}
                    {raceHorses.length > 0 && status !== 'IN_PROGRESS' && status !== 'BETTING_OPEN' && (
                      <div className="border-t border-gray-700 pt-4">
                        <p className="text-sm text-gray-400 mb-3">{raceHorses.length} Horses</p>
                        <Racecard
                          runners={raceHorses}
                          state={status === 'COMPLETED' ? 'post' : status === 'BETTING_CLOSED' ? 'live' : 'pre'}
                          myHorseIds={myRaceHorseIds}
                          stakes={stakesForRace(race.id)}
                          payouts={payoutsForRace(race.id)}
                        />
                      </div>
                    )}
                    {/* BET SLIP — preview "you'd win €X" before placing, then place the bet */}
                    {canBetOnRace(race) && (
                      <RaceBetSlip
                        raceId={race.id}
                        eventId={eventId}
                        horses={raceHorses.map((h, idx) => ({
                          id: h.id,
                          name: h.name || h.horseName,
                          odds: h.odds,
                          position: h.position || idx + 1,
                          ownerName: h.ownerName,
                          jockeyName: h.jockeyName,
                          backstory: h.backstory,
                          number: h.number,
                          silksSpec: h.silksSpec,
                        }))}
                        balance={walletBalance}
                        onBetPlaced={handleBetPlaced}
                        myHorseIds={myRaceHorseIds}
                      />
                    )}
                    {(status === 'IN_PROGRESS' || status === 'COMPLETED') && (
                      <div className="mt-4">
                        <Button size="sm" variant="secondary" onClick={() => setWatchingRace(race)} leftIcon={<Play className="w-4 h-4" />}>
                          Watch Race
                        </Button>
                      </div>
                    )}
                    {status === 'COMPLETED' && winner && (
                      <div className="border-t border-gray-700 pt-4 mt-4">
                        <div className="flex items-center gap-2"><Trophy className="w-5 h-5 text-gold" /><span className="text-white font-semibold">Winner: {winner.name}</span></div>
                        {raceBets.length > 0 && raceBets.every((b) => b.status === 'WON' || b.status === 'LOST') && (
                          <div className={`mt-2 p-2 rounded-lg ${raceWinnings > 0 ? 'bg-green-500/20' : 'bg-red-500/20'}`}>{raceWinnings > 0 ? <p className="text-green-400">🎉 You won {raceWinnings.toLocaleString()} credits!</p> : <p className="text-red-400">Better luck next time!</p>}</div>
                        )}
                      </div>
                    )}
                    </>
                    )}
                  </Card>
                );
              })}
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
