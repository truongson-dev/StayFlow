import { describe, expect, it } from 'vitest';
import { createBottomPin } from './bottom-pin';

const at = (offset: number, content: number, viewport = 800) => ({
  contentOffset: { y: offset },
  layoutMeasurement: { height: viewport },
  contentSize: { height: content },
});

describe('createBottomPin (R7-android-04)', () => {
  it('opens a channel at its newest message even when the first layout reports the top of the list', () => {
    const pin = createBottomPin(true);
    expect(pin.contentChanged(false)).toBe(true); // skeleton
    // Layout-time scroll at the top of a long list, before the initial scroll to the end happened.
    expect(pin.scrolled(at(0, 4000))).toBe(true);
    expect(pin.contentChanged(true)).toBe(true); // messages laid out: scroll to the end
    expect(pin.scrolled(at(0, 4000))).toBe(true); // a stale event still cannot unpin
    expect(pin.scrolled(at(3200, 4000))).toBe(true); // the scroll to the end arrived
    expect(pin.contentChanged(true)).toBe(true); // a late image keeps it at the end
  });

  it('lets the reader scroll away once the first scroll to the end has settled, and follows a sent message', () => {
    const pin = createBottomPin(true);
    pin.contentChanged(true);
    pin.scrolled(at(3200, 4000));
    expect(pin.scrolled(at(1200, 4000))).toBe(false);
    expect(pin.contentChanged(true)).toBe(false); // a new message does not yank the reader down
    expect(pin.scrolled(at(3150, 4000))).toBe(true); // back within the slack of the end
    pin.scrolled(at(0, 4000));
    pin.pin();
    expect(pin.contentChanged(true)).toBe(true);
  });

  it('starts unpinned for a task conversation or a notification target and pins when the reader reaches the end', () => {
    const pin = createBottomPin(false);
    expect(pin.contentChanged(true)).toBe(false);
    expect(pin.scrolled(at(3200, 4000))).toBe(true);
    expect(pin.contentChanged(true)).toBe(true);
  });
});
