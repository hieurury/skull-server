import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';
export const objectId = z.string().regex(/^[a-fA-F0-9]{24}$/);
const title = z.string().trim().min(1).max(500);
const date = z.union([
  z.date(),
  z
    .string()
    .refine(
      (v) =>
        /^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(v) && !Number.isNaN(Date.parse(v)),
      'Invalid date',
    ),
]);
const location = z.object({
  name: z.string().optional(),
  address: z.string().optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
});
const taskStatus = z.enum(['pending', 'in_progress', 'completed', 'skipped']);
export const taskInput = z.object({
  title,
  description: z.string().optional(),
  type: z.enum(['work', 'schedule']).optional(),
  status: taskStatus.optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
  scheduledDate: date.optional(),
  completedDate: date.optional(),
  startTime: z.string().optional(),
  endTime: z.string().optional(),
  location: location.optional(),
  planId: objectId.optional(),
  reminders: z.array(z.number().int().nonnegative()).optional(),
});
export const taskUpdate = taskInput.partial().extend({
  scheduledDate: date.nullable().optional(),
  completedDate: date.nullable().optional(),
  startTime: z.string().nullable().optional(),
  endTime: z.string().nullable().optional(),
  location: location.nullable().optional(),
  planId: objectId.nullable().optional(),
});
const planItem = z.object({
  taskId: objectId,
  order: z.number().int().nonnegative().optional(),
  status: taskStatus.optional(),
  note: z.string().optional(),
});
export const planInput = z.object({
  title,
  description: z.string().optional(),
  status: z.enum(['active', 'completed', 'archived']).optional(),
  startDate: date.optional(),
  targetDate: date.optional(),
  items: z.array(planItem).max(500).optional(),
});
export const planUpdate = planInput
  .partial()
  .extend({
    startDate: date.nullable().optional(),
    targetDate: date.nullable().optional(),
  });
export const planWithTasks = planInput
  .omit({ items: true })
  .extend({
    tasks: z
      .array(
        taskInput
          .omit({ planId: true })
          .extend({ note: z.string().optional() }),
      )
      .max(500),
  });
export function validate<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success)
    throw new BadRequestException(
      result.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join('; '),
    );
  return result.data;
}
