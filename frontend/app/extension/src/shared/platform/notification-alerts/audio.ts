import { browser } from 'wxt/browser';

/** The offscreen document exists only for actual audio playback. No silent keepalive. */
export function installNotificationAudio() {
  let context: AudioContext | null = null;
  browser.runtime.onMessage.addListener((message: unknown, sender, reply) => {
    if (
      sender.id !== browser.runtime.id ||
      !message ||
      typeof message !== 'object' ||
      !('type' in message) ||
      message.type !== 'NOTIFICATION_PLAY_AUDIO'
    )
      return;
    void (async () => {
      context ??= new AudioContext();
      await context.resume();
      const start = context.currentTime;
      for (const [offset, frequency] of [
        [0, 880],
        [0.16, 1174.66],
      ] as const) {
        const tone = context.createOscillator();
        const volume = context.createGain();
        tone.frequency.value = frequency;
        volume.gain.setValueAtTime(0, start + offset);
        volume.gain.linearRampToValueAtTime(0.12, start + offset + 0.015);
        volume.gain.exponentialRampToValueAtTime(0.001, start + offset + 0.28);
        tone.connect(volume);
        volume.connect(context.destination);
        tone.start(start + offset);
        tone.stop(start + offset + 0.3);
        tone.onended = () => {
          tone.disconnect();
          volume.disconnect();
        };
      }
    })().then(
      () => reply({ ok: true }),
      () => reply({ ok: false }),
    );
    return true;
  });
}
