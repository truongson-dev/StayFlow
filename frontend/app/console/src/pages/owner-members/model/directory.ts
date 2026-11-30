import type { AccommodationOwner } from '@repo/entities/property';
import type { Staff } from '@repo/entities/staff';

/** A row of the hotel's member directory: the hotel Owner, pinned first, then its Staff. */
export type DirectoryMember =
  { kind: 'owner'; owner: AccommodationOwner; viewerIsOwner: boolean } | { kind: 'staff'; staff: Staff };

export interface Directory {
  /** Owner first, then Staff in the order given; only those matching the search. */
  rows: DirectoryMember[];
  /** Every member of the hotel, the Owner included, however the search narrows the rows. */
  total: number;
  /** Members whose accounts are active, including the Owner. */
  active: number;
}

const read = (...parts: (string | null | undefined)[]) => parts.join(' ').toLocaleLowerCase('vi');

/** The directory the page shows; `needle` is the trimmed, lower-cased search text (empty shows everyone). */
export function directoryOf(
  owner: AccommodationOwner,
  viewerIsOwner: boolean,
  staff: readonly Staff[],
  needle: string,
): Directory {
  const members: DirectoryMember[] = [
    { kind: 'owner', owner, viewerIsOwner },
    ...staff.map((item): DirectoryMember => ({ kind: 'staff', staff: item })),
  ];
  const matches = (member: DirectoryMember) =>
    read(
      ...(member.kind === 'owner'
        ? [member.owner.email, member.owner.name, member.owner.phone]
        : [member.staff.email, member.staff.name, member.staff.phone]),
    ).includes(needle);
  return {
    rows: needle ? members.filter(matches) : members,
    total: members.length,
    active: Number(owner.active) + staff.filter((item) => item.active).length,
  };
}
