import { TaskType, TaskStatus, TaskPriority } from '../schemas/task.schema';

export class LocationInputDto {
  name?: string;
  address?: string;
  latitude?: number;
  longitude?: number;
}

export class CreateTaskDto {
  title: string;
  description?: string;
  type?: TaskType; // 'work' | 'schedule'
  status?: TaskStatus; // 'pending' | 'in_progress' | 'completed' | 'skipped'
  priority?: TaskPriority; // 'low' | 'medium' | 'high' | 'urgent'
  scheduledDate?: string | Date;
  startTime?: string;
  endTime?: string;
  completedDate?: string | Date;
  location?: LocationInputDto;
  planId?: string;
  reminders?: number[];
}
