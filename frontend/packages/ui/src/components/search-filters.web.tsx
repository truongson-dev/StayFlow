import { useState, type ReactNode } from 'react';
import { ContentDialog } from './option-dialog.web';
import { FilterIconButton } from './search-filter-bar';
import { FilterLabelsContext } from '../presentation-context';

/** Existing controlled criteria keep their update semantics; this surface only groups them behind an icon. */
export function SearchFilters({
  label,
  closeLabel,
  count = 0,
  children,
}: {
  label: string;
  closeLabel: string;
  count?: number;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <FilterIconButton label={label} count={count} open={open} onPress={() => setOpen(true)} />
      {open && (
        <ContentDialog title={label} closeLabel={closeLabel} onClose={() => setOpen(false)} closePlacement="header">
          <FilterLabelsContext.Provider value={true}>
            <div style={{ display: 'grid', gap: 12, minWidth: 0 }}>{children}</div>
          </FilterLabelsContext.Provider>
        </ContentDialog>
      )}
    </>
  );
}
