'use client';

import { clsx } from 'clsx';

// Runners and footage come from races 1..N of the race library.
const OPTIONS = [
  { races: 4, runners: 24, footage: 18 },
  { races: 6, runners: 42, footage: 29 },
  { races: 8, runners: 90, footage: 44 },
];

interface RaceCountPickerProps {
  value: number;
  onChange: (races: number) => void;
  disabled?: boolean;
}

export default function RaceCountPicker({ value, onChange, disabled }: RaceCountPickerProps) {
  return (
    <div>
      <p className="block text-sm font-medium text-gray-300 mb-2">Number of Races</p>
      <div className="grid grid-cols-3 gap-3" role="radiogroup" aria-label="Number of races">
        {OPTIONS.map((option) => (
          <button
            key={option.races}
            type="button"
            role="radio"
            aria-checked={value === option.races}
            disabled={disabled}
            onClick={() => onChange(option.races)}
            className={clsx(
              'p-4 rounded-lg border text-center transition-colors disabled:opacity-50 disabled:cursor-not-allowed',
              value === option.races
                ? 'bg-gold/10 border-gold text-gold'
                : 'bg-night-lighter border-night-lighter text-white hover:border-gold/40',
            )}
          >
            <span className="block text-2xl font-bold">{option.races} races</span>
            <span className="block text-xs text-gray-400 mt-1">
              {option.runners} horses, {option.footage} min of racing
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Ask before dropping races; returns false if the organiser backs out. */
export function confirmRaceCountChange(from: number, to: number): boolean {
  if (to >= from) return true;
  const dropped = Array.from({ length: from - to }, (_, i) => to + 1 + i);
  const list = `${dropped.slice(0, -1).join(', ')} and ${dropped[dropped.length - 1]}`;
  return confirm(
    `This removes races ${list} and any commentary made for them. ` +
      'Guest horses in those races are kept, but you will need to assign them again. Continue?',
  );
}
