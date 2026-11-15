import { describe, expect, it } from 'vitest';
import { voiceOfActiveChannelScreen, voiceOfScreen, withoutChannelScreen } from './channel-screen';

const home = { name: 'home' };
const channel = (id: string) => ({ name: 'channel', channel: { id } });

describe('closing the screen of a channel the user left', () => {
  it('closes the channel screen on top', () => {
    expect(withoutChannelScreen([home, channel('one')], 'one')).toEqual([home]);
  });

  it('leaves the stack alone once the user has moved on to another screen or channel', () => {
    const settings = [home, channel('one'), { name: 'settings' }];
    expect(withoutChannelScreen(settings, 'one')).toBe(settings);
    const other = [home, channel('one'), channel('two')];
    expect(withoutChannelScreen(other, 'one')).toBe(other);
  });

  it('never closes the only screen', () => {
    const only = [channel('one')];
    expect(withoutChannelScreen(only, 'one')).toBe(only);
  });
});

describe('the voice a channel screen gets', () => {
  const open = (id: string) => ({ channel: { id }, resource: { voice: `voice of ${id}` } });

  it('is the voice of the channel the screen shows', () => {
    expect(voiceOfScreen(open('one'), 'one')).toBe('voice of one');
  });

  it('is nothing while the open resources belong to another channel, as when the user moved to a new one', () => {
    expect(voiceOfScreen(open('one'), 'two')).toBeUndefined();
  });

  it('is nothing before any channel has resources', () => {
    expect(voiceOfScreen(null, 'one')).toBeUndefined();
  });
});

describe('the voice controlled from the navbar', () => {
  const open = (id: string) => ({ channel: { id }, resource: { voice: `voice of ${id}` } });

  it('is available only on the matching channel screen', () => {
    expect(voiceOfActiveChannelScreen(open('reception'), channel('reception'))).toBe('voice of reception');
  });

  it('is unavailable on Home even when the previous channel connection is still alive', () => {
    expect(voiceOfActiveChannelScreen(open('reception'), home)).toBeUndefined();
  });

  it('is unavailable while a different channel screen is being opened', () => {
    expect(voiceOfActiveChannelScreen(open('reception'), channel('housekeeping'))).toBeUndefined();
  });
});
