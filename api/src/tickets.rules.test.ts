import { describe, expect, it } from 'vitest';
import {
  canTransitionStatus,
  computeSlaOnCreate,
  computeSlaOnUpdate,
  isSlaPriority,
} from './tickets.rules.js';

describe('ticket status transitions', () => {
  it('allows valid transitions from open, in_progress, and resolved', () => {
    expect(canTransitionStatus('open', 'open')).toBe(true);
    expect(canTransitionStatus('open', 'in_progress')).toBe(true);
    expect(canTransitionStatus('open', 'resolved')).toBe(true);
    expect(canTransitionStatus('open', 'closed')).toBe(true);

    expect(canTransitionStatus('in_progress', 'open')).toBe(true);
    expect(canTransitionStatus('in_progress', 'resolved')).toBe(true);

    expect(canTransitionStatus('resolved', 'in_progress')).toBe(true);
    expect(canTransitionStatus('resolved', 'closed')).toBe(true);
  });

  it('rejects invalid transitions and any transition from closed', () => {
    expect(canTransitionStatus('in_progress', 'closed')).toBe(false);
    expect(canTransitionStatus('resolved', 'open')).toBe(false);

    expect(canTransitionStatus('closed', 'closed')).toBe(false);
    expect(canTransitionStatus('closed', 'open')).toBe(false);
    expect(canTransitionStatus('closed', 'in_progress')).toBe(false);
    expect(canTransitionStatus('closed', 'resolved')).toBe(false);
  });
});

describe('SLA rules', () => {
  const now = new Date('2026-01-01T10:00:00.000Z');
  const existingDeadline = new Date('2026-01-01T10:02:00.000Z');

  it('identifies high and urgent as SLA priorities', () => {
    expect(isSlaPriority('low')).toBe(false);
    expect(isSlaPriority('medium')).toBe(false);
    expect(isSlaPriority('high')).toBe(true);
    expect(isSlaPriority('urgent')).toBe(true);
  });

  it('sets SLA deadline on create for every priority using its configured minutes', () => {
    expect(computeSlaOnCreate('low', now, 60)).toEqual(new Date('2026-01-01T11:00:00.000Z'));
    expect(computeSlaOnCreate('medium', now, 30)).toEqual(new Date('2026-01-01T10:30:00.000Z'));
    expect(computeSlaOnCreate('high', now, 2)).toEqual(new Date('2026-01-01T10:02:00.000Z'));
    expect(computeSlaOnCreate('urgent', now, 5)).toEqual(new Date('2026-01-01T10:05:00.000Z'));
  });

  it('starts clock if unset and preserves existing deadline across priority changes', () => {
    expect(
      computeSlaOnUpdate({
        currentStatus: 'open',
        currentPriority: 'medium',
        currentSlaDueAt: null,
        nextStatus: 'open',
        nextPriority: 'high',
        now,
        slaMinutes: 2,
      }),
    ).toEqual(new Date('2026-01-01T10:02:00.000Z'));

    const later = new Date('2026-01-01T10:01:30.000Z');
    expect(
      computeSlaOnUpdate({
        currentStatus: 'open',
        currentPriority: 'high',
        currentSlaDueAt: existingDeadline,
        nextStatus: 'open',
        nextPriority: 'urgent',
        now: later,
        slaMinutes: 2,
      }),
    ).toEqual(existingDeadline);
  });

  it('preserves FRT deadline when priority changes and clears when resolved/closed', () => {
    expect(
      computeSlaOnUpdate({
        currentStatus: 'open',
        currentPriority: 'high',
        currentSlaDueAt: existingDeadline,
        nextStatus: 'open',
        nextPriority: 'medium',
        now,
        slaMinutes: 30,
      }),
    ).toEqual(existingDeadline);

    expect(
      computeSlaOnUpdate({
        currentStatus: 'in_progress',
        currentPriority: 'urgent',
        currentSlaDueAt: existingDeadline,
        nextStatus: 'resolved',
        nextPriority: 'urgent',
        now,
        slaMinutes: 2,
      }),
    ).toBeNull();

    expect(
      computeSlaOnUpdate({
        currentStatus: 'open',
        currentPriority: 'high',
        currentSlaDueAt: existingDeadline,
        nextStatus: 'closed',
        nextPriority: 'high',
        now,
        slaMinutes: 2,
      }),
    ).toBeNull();
  });

  it('stops FRT clock based on configured frtStopStatus', () => {
    expect(
      computeSlaOnUpdate({
        currentStatus: 'open',
        currentPriority: 'urgent',
        currentSlaDueAt: existingDeadline,
        nextStatus: 'in_progress',
        nextPriority: 'urgent',
        now,
        slaMinutes: 2,
        frtStopStatus: 'in_progress',
      }),
    ).toBeNull();

    expect(
      computeSlaOnUpdate({
        currentStatus: 'open',
        currentPriority: 'urgent',
        currentSlaDueAt: existingDeadline,
        nextStatus: 'in_progress',
        nextPriority: 'urgent',
        now,
        slaMinutes: 2,
        frtStopStatus: 'resolved',
      }),
    ).toEqual(existingDeadline);
  });
});
