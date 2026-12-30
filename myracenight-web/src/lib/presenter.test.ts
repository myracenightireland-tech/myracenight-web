import { describe, expect, it } from 'vitest';
import { captionMs, footageWindow, watchdogMs } from './presenter';

describe('presenter timing', () => {
  it('keeps short captions readable and gives long ones more time', () => {
    expect(captionMs('Hi')).toBe(3000);
    expect(captionMs('x'.repeat(140))).toBe(10000);
  });
  it('only cuts a line off well after it should have finished', () => {
    const text = 'x'.repeat(200);
    expect(watchdogMs(text)).toBeGreaterThan(captionMs(text) * 1.5);
  });
  it('never shows the finish before the race has been run', () => {
    expect(footageWindow('BUILD_UP', 300)).toEqual({ from: 0, to: 12 });
    expect(footageWindow('INTRO', 300).to).toBeLessThanOrEqual(12);
    expect(footageWindow('WRAP_UP', 300).from).toBe(275);
    expect(footageWindow('BUILD_UP', NaN)).toEqual({ from: 0, to: 12 });
  });
});
