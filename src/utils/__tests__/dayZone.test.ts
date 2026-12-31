import { dayIn, dayStart, dayZone, setDayZone } from '../dayZone';

afterEach(() => setDayZone(null));
const at = (iso: string) => new Date(iso);

describe('which day it is', () => {
  it("follows the account's own time zone, not Lagos", () => {
    setDayZone({ timezone: 'Europe/London' });
    expect(dayIn(at('2026-12-29T23:30:00Z'))).toBe('2026-12-29'); // Tuesday, half past eleven at night in London
    expect(dayIn(at('2026-12-30T00:00:00Z'))).toBe('2026-12-30');
    setDayZone({ timezone: 'America/New_York' });
    expect(dayIn(at('2026-12-30T04:59:00Z'))).toBe('2026-12-29');
  });

  it('follows summer time', () => {
    setDayZone({ timezone: 'Europe/London' });
    expect(dayIn(at('2026-07-01T23:30:00Z'))).toBe('2026-07-02');
  });

  it("is the phone's own zone until the backend has answered", () => {
    expect(dayZone()).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
  });

  it('moves to a new zone at the moment the backend does, not before', () => {
    setDayZone({ timezone: 'Europe/London', next: 'America/New_York', nextAt: Date.parse('2026-12-30T05:00:00Z') });
    expect(dayZone(at('2026-12-30T04:59:00Z'))).toBe('Europe/London');
    expect(dayZone(at('2026-12-30T05:00:00Z'))).toBe('America/New_York');
  });

  it('ignores a zone this phone does not know', () => {
    setDayZone({ timezone: 'Mars/Olympus' });
    expect(dayIn(at('2026-12-29T12:00:00Z'))).toBe('2026-12-29');
  });
});

describe('when a day starts', () => {
  it.each([
    ['Europe/London', '2026-12-30', '2026-12-30T00:00:00.000Z'],
    ['Europe/London', '2026-07-02', '2026-07-01T23:00:00.000Z'],
    ['America/New_York', '2026-12-30', '2026-12-30T05:00:00.000Z'],
    ['Asia/Kolkata', '2026-12-30', '2026-12-29T18:30:00.000Z'],
    ['Pacific/Kiritimati', '2026-12-30', '2026-12-29T10:00:00.000Z'],
    ['Pacific/Pago_Pago', '2026-12-30', '2026-12-30T11:00:00.000Z'],
  ])('%s, %s', (timezone, day, start) => {
    setDayZone({ timezone });
    expect(dayStart(day).toISOString()).toBe(start);
  });
});
