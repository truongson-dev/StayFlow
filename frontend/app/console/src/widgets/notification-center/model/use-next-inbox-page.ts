import { useState } from 'react';

/** Next-page failures belong to each tab until its explicit retry, independently of SSE refetches. */
export function useNextInboxPage(unreadOnly: boolean, fetchNextPage: () => Promise<{ isError: boolean }>) {
  const [failed, setFailed] = useState({ unread: false, all: false });
  const tab = unreadOnly ? 'unread' : 'all';
  const load = async () => {
    try {
      const result = await fetchNextPage();
      if (result.isError) setFailed((current) => ({ ...current, [tab]: true }));
    } catch {
      setFailed((current) => ({ ...current, [tab]: true }));
    }
  };
  return {
    nextPageFailed: failed[tab],
    loadNextPage: () => {
      if (!failed[tab]) void load();
    },
    retryNextPage: () => {
      setFailed((current) => ({ ...current, [tab]: false }));
      void load();
    },
  };
}
