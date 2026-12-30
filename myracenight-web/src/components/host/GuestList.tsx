'use client';

// Who has bought a ticket. Used on the Guests page (with contact details) and
// in host mode, where it goes up on the big screen - so no contact details.

import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, RefreshCw, Search } from 'lucide-react';
import { Badge, Spinner } from '@/components/ui';
import { api } from '@/lib/api';
import { Horse, Ticket } from '@/types';

type GuestTicket = Ticket & {
  user?: Ticket['user'] & { purchasedBy?: { firstName: string; lastName: string } | null };
};

interface GuestListProps {
  eventId: string;
  showContact?: boolean;
}

export default function GuestList({ eventId, showContact = false }: GuestListProps) {
  const [tickets, setTickets] = useState<GuestTicket[] | null>(null);
  const [horses, setHorses] = useState<Horse[]>([]);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [ticketData, horseData] = await Promise.all([
        api.getEventTickets(eventId),
        api.getEventHorses(eventId),
      ]);
      setTickets(ticketData);
      setHorses(horseData);
    } catch (err: any) {
      setError(err?.message || 'Failed to load guests');
    } finally {
      setLoading(false);
    }
  }, [eventId]);

  useEffect(() => {
    load();
  }, [load]);

  if (tickets === null) {
    return error ? (
      <p className="py-8 text-center text-red-400 flex items-center justify-center gap-2">
        <AlertCircle className="w-5 h-5" /> {error}
      </p>
    ) : (
      <div className="py-8 flex justify-center">
        <Spinner size="lg" />
      </div>
    );
  }

  const fullName = (t: GuestTicket) =>
    `${t.user?.firstName || ''} ${t.user?.lastName || ''}`.trim() || 'Unknown guest';
  const guests = tickets.filter((t) => fullName(t).toLowerCase().includes(search.trim().toLowerCase()));
  const withHorse = tickets.filter((t) => horses.some((h) => h.userId === t.userId)).length;

  return (
    <div data-testid="guest-list">
      <div className="flex items-center justify-between mb-4">
        <p className="text-gray-400 text-sm">
          <span className="text-gold font-bold text-lg">{tickets.length}</span>{' '}
          {tickets.length === 1 ? 'ticket' : 'tickets'} sold, {withHorse} with a horse entered
        </p>
        <button
          onClick={load}
          className="flex items-center gap-2 text-gray-400 hover:text-white text-sm"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>
      {error && <p className="mb-4 text-sm text-red-400">{error}</p>}

      {tickets.length > 8 && (
        <div className="relative mb-4">
          <Search className="w-4 h-4 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Find a guest"
            className="w-full bg-night-lighter rounded-lg pl-9 pr-3 py-2 text-white placeholder-gray-500"
          />
        </div>
      )}

      {tickets.length === 0 ? (
        <p className="py-8 text-center text-gray-400">No tickets sold yet</p>
      ) : guests.length === 0 ? (
        <p className="py-8 text-center text-gray-400">No guest by that name</p>
      ) : (
        <ul className="divide-y divide-night-lighter">
          {guests.map((ticket) => {
            const theirHorses = horses.filter((h) => h.userId === ticket.userId);
            const buyer = ticket.user?.purchasedBy;
            return (
              <li key={ticket.id} className="py-3 flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="font-medium text-white">{fullName(ticket)}</p>
                  {showContact && (
                    <p className="text-sm text-gray-400 break-all">
                      {[ticket.user?.phone, ticket.user?.email].filter(Boolean).join(' · ') ||
                        'No contact details'}
                    </p>
                  )}
                  {buyer && (
                    <p className="text-xs text-gray-500">
                      Bought by {buyer.firstName} {buyer.lastName}
                    </p>
                  )}
                </div>
                <div className="text-right flex-shrink-0 max-w-[50%]">
                  {theirHorses.length > 0 ? (
                    <p className="text-sm text-gold">{theirHorses.map((h) => h.name).join(', ')}</p>
                  ) : (
                    <Badge variant="warning">No horse yet</Badge>
                  )}
                  {ticket.createdAt && (
                    <p className="text-xs text-gray-500 mt-1">
                      {new Date(ticket.createdAt).toLocaleString('en-IE', {
                        day: 'numeric',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
