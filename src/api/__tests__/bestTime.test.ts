import { formatHour, getBestTime, notifyBestTimeSettingChanged, onBestTimeSettingChanged, toBestTime } from '../bestTime';

describe('toBestTime', () => {
  it('reads a real answer', () => {
    expect(toBestTime({ enabled: true, hour: 19, basedOn: 12, minPosts: 5, timeZone: 'UTC' })).toEqual({ enabled: true, hour: 19, basedOn: 12, minPosts: 5 });
  });
  it('keeps "not enough posts yet" as hour null', () => {
    expect(toBestTime({ enabled: true, hour: null, basedOn: 2, minPosts: 5 })).toEqual({ enabled: true, hour: null, basedOn: 2, minPosts: 5 });
  });
  it('never shows an hour when the switch is off', () => {
    expect(toBestTime({ enabled: false, hour: 9, basedOn: 0 })).toEqual({ enabled: false, hour: null, basedOn: 0, minPosts: 5 });
  });
  it('rejects anything else, so the general tip stays', () => {
    expect(toBestTime(null)).toBeNull();
    expect(toBestTime({ error: 'Unauthorized' })).toBeNull();
    expect(toBestTime({ enabled: true, hour: 25, basedOn: 9 })?.hour).toBeNull();
    expect(toBestTime({ enabled: true, hour: 7.5, basedOn: -1 })).toEqual({ enabled: true, hour: null, basedOn: 0, minPosts: 5 });
  });
});

describe('getBestTime', () => {
  it('asks with the time zone', async () => {
    const paths: string[] = [];
    const client = { get: async <T,>(path: string) => { paths.push(path); return { enabled: true, hour: 8, basedOn: 6, minPosts: 5 } as T; } };
    expect(await getBestTime(client, 'America/New_York')).toEqual({ enabled: true, hour: 8, basedOn: 6, minPosts: 5 });
    expect(paths).toEqual(['/api/schedule/best-time?tz=America%2FNew_York']);
  });
});

describe('formatHour', () => {
  it('matches the app time format', () => {
    expect(formatHour(0)).toBe('12:00 AM');
    expect(formatHour(9)).toBe('9:00 AM');
    expect(formatHour(12)).toBe('12:00 PM');
    expect(formatHour(19)).toBe('7:00 PM');
  });
});

describe('setting change listeners', () => {
  it('tells subscribers, and stops after unsubscribe', () => {
    const l = jest.fn();
    const off = onBestTimeSettingChanged(l);
    notifyBestTimeSettingChanged();
    off();
    notifyBestTimeSettingChanged();
    expect(l).toHaveBeenCalledTimes(1);
  });
});
