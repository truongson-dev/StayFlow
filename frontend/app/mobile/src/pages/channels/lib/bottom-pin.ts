/** What a scroll event reports about the conversation list. */
export interface ScrollMetrics {
  contentOffset: { y: number };
  layoutMeasurement: { height: number };
  contentSize: { height: number };
}

const nearBottomSlack = 100;

export const isNearBottom = ({ contentOffset, layoutMeasurement, contentSize }: ScrollMetrics) =>
  contentOffset.y + layoutMeasurement.height >= contentSize.height - nearBottomSlack;

/**
 * Keeps a conversation on its newest message until the reader scrolls away (R7-android-04). A channel opened pinned
 * stays pinned while its first layout settles: scroll events then report the top of a list that is still growing,
 * so only a scroll seen at the end after messages were laid out lets later scrolls unpin it.
 */
export function createBottomPin(pinned: boolean) {
  let settling = pinned;
  let reachedEnd = false;
  return {
    get pinned() {
      return pinned;
    },
    /** A scroll event; returns whether the list is still pinned to its end. */
    scrolled(metrics: ScrollMetrics): boolean {
      const near = isNearBottom(metrics);
      if (settling) {
        if (near && reachedEnd) settling = false;
        return pinned;
      }
      pinned = near;
      return pinned;
    },
    /** The content changed size; returns whether to scroll to the end. */
    contentChanged(hasMessages: boolean): boolean {
      if (!pinned) return false;
      if (hasMessages) reachedEnd = true;
      return true;
    },
    /** The reader sent a message: follow it to the end. */
    pin() {
      pinned = true;
    },
  };
}
