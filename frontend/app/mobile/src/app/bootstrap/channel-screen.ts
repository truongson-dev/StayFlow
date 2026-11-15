type ScreenLike = { name: string; channel?: { id: string } };

/**
 * The screens once the user left the voice of a channel from its own screen: that screen goes with it. The leave can
 * finish after the user moved on or the app was backgrounded, so only the channel screen itself is ever closed.
 */
export function withoutChannelScreen<T extends ScreenLike>(screens: T[], channelId: string): T[] {
  const top = screens.at(-1);
  return screens.length > 1 && top?.name === 'channel' && top.channel?.id === channelId
    ? screens.slice(0, -1)
    : screens;
}

/**
 * The voice a channel screen gets. The open resources belong to one channel, and they can still be the previous
 * channel's while the screen of a newly opened one is already shown.
 */
export function voiceOfScreen<V>(
  open: { channel: { id: string }; resource: { voice: V } } | null | undefined,
  channelId: string,
): V | undefined {
  return open?.channel.id === channelId ? open.resource.voice : undefined;
}

/**
 * The navbar can transmit only while the user is looking at the matching channel. An internal voice connection may
 * deliberately outlive its screen for a moment, but it must never turn the microphone on from Home or another tab.
 */
export function voiceOfActiveChannelScreen<V>(
  open: { channel: { id: string }; resource: { voice: V } } | null | undefined,
  screen: ScreenLike,
): V | undefined {
  return screen.name === 'channel' && screen.channel ? voiceOfScreen(open, screen.channel.id) : undefined;
}
