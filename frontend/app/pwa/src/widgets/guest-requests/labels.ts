import { guestTaskActivityLabel, guestTaskStatusLabels, taskCategoryLabels, type Task } from '@repo/entities/task';

// The shared task labels (entities/task, C20) as Vietnamese source copy; callers translate it at render so a language
// switch applies. Guests read the same category names as staff and their own status and timeline wording.

export const categoryLabel = (category: Task['category']) => taskCategoryLabels[category].key;

export const statusLabel = (status: Task['status']) => guestTaskStatusLabels[status].key;

export const activityLabel = (action: string) => guestTaskActivityLabel({ action }).key;
