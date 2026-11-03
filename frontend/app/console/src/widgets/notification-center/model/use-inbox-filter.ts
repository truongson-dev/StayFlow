import { useCallback, useState } from 'react';

/**
 * What one inbox panel shows: closed it loads nothing, open it lists the unread notifications first and the whole
 * inbox on request. Each opening starts on the unread ones again. The caller builds the feed query from `unreadOnly`.
 */
export function useInboxFilter() {
  const [open, setOpen] = useState(false);
  const [unreadOnly, setUnreadOnly] = useState(true);
  const changeOpen = useCallback((next: boolean) => {
    if (next) setUnreadOnly(true);
    setOpen(next);
  }, []);
  return {
    open,
    setOpen: changeOpen,
    unreadOnly,
    setUnreadOnly,
  };
}
