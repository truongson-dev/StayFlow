import { isTaskExecutionStaff } from '@repo/entities/task';
import { TaskExecutionPage } from './task-execution-page';
import { ReceptionTaskDetail } from './reception-task-detail';

export function TaskDetailPage(props: Parameters<typeof TaskExecutionPage>[0]) {
  // Execution remains available to existing field staff; desk/viewer roles use the operational read/dispatch view.
  const executes = isTaskExecutionStaff(props.access.roleCodes);
  return executes ? <TaskExecutionPage {...props} /> : <ReceptionTaskDetail {...props} />;
}
