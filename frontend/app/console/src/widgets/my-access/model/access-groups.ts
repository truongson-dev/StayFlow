import { groupPermissionsByResource, permissionPresentation } from '@repo/entities/access';

/** Permissions a group lists before the rest fold behind "Xem thêm n quyền". */
export const GROUP_PREVIEW = 5;

export interface AccessGroup {
  /** The resource's display name in the active language. */
  title: string;
  /** What the caller may do in it, in the active language. */
  actions: { code: string; label: string }[];
}

/**
 * The caller's own grants by catalog resource, so a long list reads as a few named groups. Groups and the actions in
 * them keep the order the server returned them in, like every other list of grants, and a repeated code counts once.
 * Display only, never a source of grants.
 */
export function accessGroups(codes: readonly string[], translate: (label: string) => string): AccessGroup[] {
  return groupPermissionsByResource([...new Set(codes)].map((code) => ({ code }))).map(({ resource, members }) => ({
    title: translate(resource),
    actions: members.map(({ code }) => ({ code, label: translate(permissionPresentation(code).action) })),
  }));
}

/** The actions a group shows now, how many wait behind "Xem thêm", and whether the group folds at all. */
export function previewOf(group: AccessGroup, showAll: boolean) {
  const shown = showAll ? group.actions : group.actions.slice(0, GROUP_PREVIEW);
  return { shown, hidden: group.actions.length - shown.length, foldable: group.actions.length > GROUP_PREVIEW };
}
