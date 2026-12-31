export type SegmentType = 'INTRO' | 'BUILD_UP' | 'WRAP_UP' | 'CLOSE';
export type SceneKind = 'title' | 'runners' | 'horse' | 'winner' | 'award';

export type Speaker = 'CORNELIUS' | 'MOSSIE';

export interface SegmentRequest {
  type: SegmentType;
  raceId?: string;
  bestNameHorseId?: string;
  bestBackstoryHorseId?: string;
}

export interface PresenterLine {
  speaker?: Speaker;
  text: string;
  scene: SceneKind;
  heading: string;
  sub?: string;
  horseIds?: string[];
  audioUrl: string | null;
}

export interface PresenterSegment {
  type: SegmentType;
  /** False when any line could not be voiced; those lines show as captions. */
  voiced: boolean;
  lines: PresenterLine[];
}

/** How long a caption stays up when there is no audio to time it. */
export function captionMs(text: string): number {
  return Math.max(3000, Math.round((text.length / 14) * 1000));
}

/** Longest a voiced line may run before the show moves on regardless. */
export function watchdogMs(text: string): number {
  return Math.round((text.length / 8) * 1000) + 8000;
}

/** Which stretch of the footage plays behind a segment: the start, or the finish once it's been run. */
export function footageWindow(type: SegmentType, duration: number): { from: number; to: number } {
  if (!Number.isFinite(duration) || duration <= 0) return { from: 0, to: 12 };
  if (type === 'WRAP_UP' || type === 'CLOSE') return { from: Math.max(0, duration - 25), to: duration - 0.3 };
  return { from: 0, to: Math.min(12, duration) };
}
