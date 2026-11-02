/** Short, readable code for a case: the first six characters of a long id, otherwise the id itself. */
export const caseCode = (caseId: string) => (caseId.length > 8 ? `#${caseId.slice(0, 6).toUpperCase()}` : caseId);
