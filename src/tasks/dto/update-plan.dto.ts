import { PlanStatus } from '../schemas/plan.schema';
import { PlanItemInputDto } from './create-plan.dto';

export class UpdatePlanDto {
  title?: string;
  description?: string;
  status?: PlanStatus;
  startDate?: string | Date | null;
  targetDate?: string | Date | null;
  items?: PlanItemInputDto[];
}
