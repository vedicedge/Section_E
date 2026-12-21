import { afterEach, describe, expect, it, vi } from 'vitest';
import { breakMoment, breakPhase, breakProblem, FIRST_BREAK, parseBreak } from '@/lib/term-break';

const ist = (s: string) => new Date(`${s}+05:30`);

describe('term break', () => {
  it('closes at midnight on 31 December and reopens at midnight on 4 January, India time', () => {
    expect(breakPhase(FIRST_BREAK, ist('2026-12-30T23:59:59'))).toBe('scheduled');
    expect(breakPhase(FIRST_BREAK, ist('2026-12-31T00:00:00'))).toBe('active');
    expect(breakPhase(FIRST_BREAK, ist('2027-01-03T23:59:59'))).toBe('active');
    expect(breakPhase(FIRST_BREAK, ist('2027-01-04T00:00:00'))).toBe('over');
  });

  it('never closes when switched off or not set', () => {
    expect(breakPhase({ ...FIRST_BREAK, on: false }, ist('2027-01-01T12:00:00'))).toBe('off');
    expect(breakPhase(null, ist('2027-01-01T12:00:00'))).toBe('off');
  });

  it('ignores a stored value it cannot use', () => {
    expect(parseBreak(null)).toBeNull();
    expect(parseBreak({ on: true, from: 'soon', until: 'later' })).toBeNull();
    expect(parseBreak({ on: true, from: FIRST_BREAK.until, until: FIRST_BREAK.from })).toBeNull();
    expect(parseBreak(FIRST_BREAK)).toEqual(FIRST_BREAK);
  });

  it('refuses missing, reversed and endless breaks', () => {
    expect(breakProblem(FIRST_BREAK)).toBeNull();
    expect(breakProblem({ from: '', until: FIRST_BREAK.until })).toMatch(/both dates/);
    expect(breakProblem({ from: FIRST_BREAK.until, until: FIRST_BREAK.from })).toMatch(/after the break starts/);
    expect(breakProblem({ from: FIRST_BREAK.from, until: '2027-12-31T00:00:00.000Z' })).toMatch(/at most 60 days/);
  });

  it('names the day, and the time only when it is not midnight', () => {
    expect(breakMoment(FIRST_BREAK.until)).toBe('Mon, 4 Jan');
    expect(breakMoment(ist('2027-01-04T09:00:00').toISOString())).toBe('Mon, 4 Jan, 9:00 am');
  });
});

describe('the built-in break', () => {
  const settings = { value: null as unknown, fail: false };
  vi.doMock('@/lib/settings', () => ({
    getSetting: async () => {
      if (settings.fail) throw new Error('database down');
      return settings.value;
    },
    setSetting: async () => {},
  }));
  vi.doMock('@/lib/session', () => ({ isAdmin: async () => false }));

  afterEach(() => {
    vi.unstubAllEnvs();
    Object.assign(settings, { value: null, fail: false });
  });
  const load = () => import('@/lib/term-break-data');

  it('applies on the live site only', async () => {
    const data = await load();
    vi.stubEnv('VERCEL_ENV', 'production');
    expect(await data.readTermBreak()).toEqual(FIRST_BREAK);
    vi.stubEnv('VERCEL_ENV', 'preview');
    expect(await data.readTermBreak()).toBeNull();
  });

  it('gives way to whatever Admin saved', async () => {
    const data = await load();
    vi.stubEnv('VERCEL_ENV', 'production');
    settings.value = { ...FIRST_BREAK, on: false };
    expect((await data.readTermBreak())?.on).toBe(false);
  });

  it('still applies when the database is unreachable', async () => {
    const data = await load();
    vi.stubEnv('VERCEL_ENV', 'production');
    settings.fail = true;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await data.onBreak(ist('2027-01-01T12:00:00'))).toBe(true);
    expect(await data.onBreak(ist('2027-01-04T00:00:00'))).toBe(false);
  });
});
