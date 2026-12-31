'use client';

import { useState } from 'react';
import { X } from 'lucide-react';
import { Button, Input, TextArea } from '@/components/ui';
import { api } from '@/lib/api';
import { Horse } from '@/types';

const FIELDS = ['name', 'ownerName', 'jockeyName', 'catchphrase', 'backstory', 'jockeyPersonality'] as const;
type Field = (typeof FIELDS)[number];

interface EditHorseProps {
  horse: Horse;
  /** The race already has commentary, which will still use the old wording. */
  hasCommentary: boolean;
  onSaved: () => void | Promise<void>;
  onClose: () => void;
}

/** Lets the organiser fix an entry instead of rejecting it. Only changed fields are sent. */
export default function EditHorse({ horse, hasCommentary, onSaved, onClose }: EditHorseProps) {
  const original = Object.fromEntries(FIELDS.map((f) => [f, horse[f] || ''])) as Record<Field, string>;
  const [form, setForm] = useState(original);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const bind = (field: Field) => ({
    name: field,
    value: form[field],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm((prev) => ({ ...prev, [field]: e.target.value })),
  });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const changes = Object.fromEntries(FIELDS.filter((f) => form[f] !== original[f]).map((f) => [f, form[f]]));
    if (Object.keys(changes).length === 0) return onClose();
    setSaving(true);
    setError('');
    try {
      await api.editHorse(horse.id, changes);
      await onSaved();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Could not save the changes');
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4">
      <form onSubmit={save} data-testid="edit-horse" className="bg-night-light rounded-xl max-w-2xl w-full max-h-[90vh] overflow-auto">
        <div className="p-6 border-b border-night-lighter flex items-center justify-between">
          <h2 className="text-xl font-bold">Edit Horse</h2>
          <button type="button" onClick={onClose} title="Close" className="p-2 hover:bg-white/10 rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-6 space-y-5">
          <Input label="Horse Name" {...bind('name')} required />
          <Input label="Owner Name" {...bind('ownerName')} required />
          <Input label="Jockey Name" {...bind('jockeyName')} helperText="Leave blank and one is made up for the commentary" />
          <Input label="Catchphrase" {...bind('catchphrase')} />
          <TextArea label="Backstory" rows={4} {...bind('backstory')} />
          <TextArea label="Jockey Style" rows={2} {...bind('jockeyPersonality')} />
          {hasCommentary && (
            <p className="text-sm text-yellow-400">
              This race already has commentary. Press Regenerate on the race afterwards so it uses the new names.
            </p>
          )}
          {error && <p role="alert" className="text-red-400">{error}</p>}
        </div>
        <div className="p-6 border-t border-night-lighter flex gap-3">
          <Button type="submit" isLoading={saving}>Save Changes</Button>
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
        </div>
      </form>
    </div>
  );
}
