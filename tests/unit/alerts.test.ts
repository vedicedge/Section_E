import { describe, expect, it } from 'vitest';
import { cardLines, needGroups, talkWhen, type AlertHomework, type Notice } from '@/lib/alerts';
import { bucketOf } from '@/lib/homework/due';
import { mayPrompt, readPromptRecord } from '@/lib/reminder-prompt';

const today = '2027-01-11';
const hw = (id: string, date: string | null, over: Partial<AlertHomework> = {}): AlertHomework => {
  const due = { date, time: null, source: 'fixed' as const };
  return { id, subjectCode: 'OM', title: id, due, bucket: bucketOf(due, today), done: false, ...over };
};
const talk = (id: string, date: string, time = '10:15') => ({ id, title: `${id} PPT`, date, time, venue: 'Auditorium', notes: '' });
const notice = (id: string, seen = false): Notice => ({ id, title: id, body: '', link: null, createdAt: '2027-01-10T05:00:00Z', seen });

describe('needs you', () => {
  it('groups homework and talks by day, nearest first, with undated homework last and past left out', () => {
    const groups = needGroups([hw('later', '2027-01-20'), hw('undated', null), hw('old', '2027-01-10'), hw('now', today)], [talk('t', '2027-01-12')]);
    expect(groups.map((g) => [g.date, g.needs.map((n) => n.item.id)])).toEqual([
      [today, ['now']],
      ['2027-01-12', ['t']],
      ['2027-01-20', ['later']],
      [null, ['undated']],
    ]);
  });

  it('within a day: by time, with what is done at the end', () => {
    const due = (time: string) => ({ date: today, time, source: 'fixed' as const });
    const [group] = needGroups([hw('done', today, { due: due('08:00'), done: true }), hw('two', today, { due: due('14:00') }), hw('any', today)], [talk('t', today)]);
    expect(group!.needs.map((n) => n.item.id)).toEqual(['t', 'two', 'any', 'done']);
  });

  it('words a talk', () => {
    expect(talkWhen(talk('t', today, '19:00'), today)).toBe('today, 7:00 pm · Auditorium');
    expect(talkWhen({ ...talk('t', '2027-01-20'), venue: ' ' }, today)).toBe('Wed, 20 Jan, 10:15 am');
  });
});

describe('the home card', () => {
  const events = [{ id: 'e', title: 'Markagon', endsOn: '2027-01-30' }];

  it('shows what is due by tomorrow, then unread notices, later talks and events', () => {
    const { lines, more } = cardLines(
      { homework: [hw('tmrw', '2027-01-12'), hw('later', '2027-01-20'), hw('ticked', today, { done: true })], talks: [talk('far', '2027-01-19')], notices: [notice('n1'), notice('read', true)], events },
      today,
    );
    expect(lines.map((l) => l.key)).toEqual(['hw-tmrw', 'notice-n1', 'talk-far', 'event-e']);
    expect(lines[0]).toMatchObject({ title: 'OM: tmrw', meta: 'due tomorrow' });
    expect(more).toBe(0);
  });

  it('counts what did not fit, and is empty when there is nothing', () => {
    expect(cardLines({ homework: [], talks: [], notices: ['a', 'b', 'c', 'd', 'e', 'f'].map((i) => notice(i)), events: [] }, today)).toMatchObject({ more: 2 });
    expect(cardLines({ homework: [hw('later', '2027-01-20')], talks: [], notices: [notice('r', true)], events: [] }, today).lines).toEqual([]);
  });
});

describe('notifications pop-up', () => {
  const week = 7 * 86_400_000;
  it('shows at most three times, a week apart', () => {
    expect(mayPrompt(readPromptRecord(null), 1000)).toBe(true);
    expect(mayPrompt({ shown: 1, at: 1000 }, 1000 + week - 1)).toBe(false);
    expect(mayPrompt({ shown: 1, at: 1000 }, 1000 + week)).toBe(true);
    expect(mayPrompt({ shown: 3, at: 0 }, 99 * week)).toBe(false);
  });
  it('treats an unreadable note as never shown', () => {
    for (const raw of ['', 'x', '[]', '{"shown":"2"}']) expect(readPromptRecord(raw)).toEqual({ shown: 0, at: 0 });
  });
});
