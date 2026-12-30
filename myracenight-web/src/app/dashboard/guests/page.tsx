'use client';

import { Users } from 'lucide-react';
import { Header } from '@/components/layout/Header';
import { Card, EmptyState, Spinner } from '@/components/ui';
import GuestList from '@/components/host/GuestList';
import { useCurrentEvent } from '@/lib/eventContext';

export default function GuestsPage() {
  const { currentEvent, isLoading } = useCurrentEvent();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Spinner size="lg" />
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <Header
        title="Guests"
        subtitle={currentEvent ? `Who has a ticket for ${currentEvent.name}` : 'Who has a ticket'}
      />
      <div className="p-4 lg:p-8">
        <Card className="max-w-3xl mx-auto">
          {currentEvent ? (
            <GuestList key={currentEvent.id} eventId={currentEvent.id} showContact />
          ) : (
            <EmptyState
              icon={<Users className="w-12 h-12" />}
              title="No event selected"
              description="Create or select an event to see who has bought tickets"
            />
          )}
        </Card>
      </div>
    </div>
  );
}
