import { PlanStatus } from '../schemas/plan.schema';

export class PlanItemInputDto {
  taskId: string;
  order?: number;
  status?: string;
  note?: string;
}

export class CreatePlanDto {
  title: string;
  description?: string;
  status?: PlanStatus; // 'active' | 'completed' | 'archived'
  startDate?: string | Date;
  targetDate?: string | Date;
  items?: PlanItemInputDto[];
}
