import { useQuery } from '@tanstack/react-query';
import { taskTimelineQueryOptions, type Task } from '@repo/entities/task';
import type { CreateTaskDependencies } from '@repo/features/create-task';

export function useTaskTimeline(d: CreateTaskDependencies, id: string, task: Pick<Task, 'updatedAt'> | undefined) {
  return useQuery({ ...taskTimelineQueryOptions(d, id, task?.updatedAt), enabled: Boolean(task) });
}
