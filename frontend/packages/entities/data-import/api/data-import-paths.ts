const root = (accommodationId: string) => `/api/dataimport/accommodations/${encodeURIComponent(accommodationId)}`;

export const dataImportPaths = {
  template: (accommodationId: string) => `${root(accommodationId)}/template`,
  preview: (accommodationId: string) => `${root(accommodationId)}/preview`,
  apply: (accommodationId: string) => `${root(accommodationId)}/apply`,
  readFile: (accommodationId: string) => `${root(accommodationId)}/read-file`,
};
