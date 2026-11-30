import { useLayoutEffect, useRef } from 'react';

/** Keep the conversation inside the visible workspace and follow replies only while pinned. */
export function useConversationLayout(conversationId: string | undefined, tab: string) {
  const columns = useRef<HTMLDivElement>(null);
  const messages = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  useLayoutEffect(() => {
    const frame = columns.current;
    const viewport = messages.current;
    const body = content.current;
    if (!frame || !viewport || !body) return;
    pinned.current = true;
    const follow = () => {
      if (pinned.current && tab !== 'activity') viewport.scrollTop = viewport.scrollHeight;
    };
    const measure = () => {
      const main = frame.closest('main, [role=main]');
      const top = frame.getBoundingClientRect().top + (main?.scrollTop ?? 0);
      frame.style.setProperty('--thread-top', `${Math.ceil(top)}px`);
      follow();
    };
    const observer = new ResizeObserver(measure);
    observer.observe(frame.parentElement!);
    const contentObserver = new ResizeObserver(follow);
    contentObserver.observe(body);
    window.addEventListener('resize', measure);
    measure();
    return () => {
      observer.disconnect();
      contentObserver.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [conversationId, tab]);
  return {
    columns,
    pinned,
    messages,
    content,
    onScroll: () => {
      const node = messages.current;
      // A reader even slightly above the end must not jump when panel widths change.
      if (node) pinned.current = node.scrollHeight - node.scrollTop - node.clientHeight <= 2;
    },
  };
}
