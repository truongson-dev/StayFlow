import { useState } from 'react';
import type { DispatchViewState } from '@/pages/dispatch';
import type { StaffViewState } from '@/pages/staff';

/** The dispatch and staff list views (page, filters, search), kept while the person moves between screens. */
export function useWorkViews() {
  const [dispatchView, setDispatchView] = useState<DispatchViewState>({
    page: 0,
    filter: 'all',
    // R5-26: the dispatch list opens on tasks still waiting for someone.
    status: 'open',
    taskSearch: '',
    taskFrom: '',
    taskUntil: '',
  });
  const [staffView, setStaffView] = useState<StaffViewState>({
    staffPage: 0,
    staffSearch: '',
    staffStatus: 'all',
    staffDuty: 'all',
  });
  return { dispatchView, setDispatchView, staffView, setStaffView };
}
