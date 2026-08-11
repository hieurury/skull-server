import { TaskType, TaskStatus, TaskPriority } from '../schemas/task.schema';
import { LocationInputDto } from './create-task.dto';

export class UpdateTaskDto {
  title?: string;
  description?: string;
  type?: TaskType;
  status?: TaskStatus;
  priority?: TaskPriority;
  scheduledDate?: string | Date | null;
  startTime?: string | null;
  endTime?: string | null;
  completedDate?: string | Date | null;
  location?: LocationInputDto | null;
  planId?: string | null;
  reminders?: number[];
}
