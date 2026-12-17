import { z } from 'zod';
const id = z.string().regex(/^[A-Za-z0-9_-]{1,250}$/);
const title = z.string().trim().min(1).max(200);
const text = z.string().max(50000);
const instant = z.string().datetime({ offset: true });
export const eventInput = z
  .object({
    title,
    start: instant,
    end: instant,
    timeZone: z
      .string()
      .default('Asia/Ho_Chi_Minh')
      .refine((v) => {
        try {
          new Intl.DateTimeFormat('en', { timeZone: v });
          return true;
        } catch {
          return false;
        }
      }, 'Invalid time zone'),
    description: text.default(''),
    attendees: z.array(z.string().email().max(254)).max(20).default([]),
    meet: z.boolean().default(false),
  })
  .strict()
  .refine(
    (v) => Date.parse(v.end) > Date.parse(v.start),
    'End must follow start',
  );
const eventChanges = z
  .object({
    title: title.optional(),
    description: text.optional(),
    start: instant.optional(),
    end: instant.optional(),
    timeZone: z
      .string()
      .optional()
      .refine((v) => {
        if (!v) return true;
        try {
          new Intl.DateTimeFormat('en', { timeZone: v });
          return true;
        } catch {
          return false;
        }
      }),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'No changes supplied')
  .refine(
    (v) => Boolean(v.start) === Boolean(v.end),
    'Supply both start and end when moving an event',
  )
  .refine(
    (v) => !v.timeZone || Boolean(v.start),
    'Supply start and end to change time zone',
  )
  .refine(
    (v) => !v.start || Date.parse(v.end!) > Date.parse(v.start),
    'End must follow start',
  );
export const writeInput = z.discriminatedUnion('operation', [
  z
    .object({
      operation: z.literal('calendar.update'),
      data: z.object({ eventId: id, changes: eventChanges }).strict(),
    })
    .strict(),
  z
    .object({
      operation: z.literal('calendar.delete'),
      data: z.object({ eventId: id }).strict(),
    })
    .strict(),
  z
    .object({ operation: z.literal('calendar.create'), data: eventInput })
    .strict(),
  z
    .object({
      operation: z.literal('docs.create'),
      data: z.object({ title }).strict(),
    })
    .strict(),
  z
    .object({
      operation: z.literal('docs.append'),
      data: z.object({ fileId: id, text: text.min(1) }).strict(),
    })
    .strict(),
  z
    .object({
      operation: z.literal('drive.createText'),
      data: z.object({ title, text }).strict(),
    })
    .strict(),
  z
    .object({
      operation: z.literal('drive.replaceText'),
      data: z.object({ fileId: id, text }).strict(),
    })
    .strict(),
  z
    .object({
      operation: z.literal('gmail.send'),
      data: z
        .object({
          to: z.array(z.string().email().max(254)).min(1).max(20),
          subject: title.refine((v) => !/[\r\n]/.test(v), 'Invalid subject'),
          body: text.min(1),
        })
        .strict(),
    })
    .strict(),
]);
export const readInput = z.discriminatedUnion('operation', [
  z
    .object({
      operation: z.literal('calendar.get'),
      data: z.object({ eventId: id }).strict(),
    })
    .strict(),
  z
    .object({
      operation: z.literal('calendar.list'),
      data: z
        .object({ from: instant.optional(), to: instant.optional() })
        .strict(),
    })
    .strict(),
  z
    .object({ operation: z.literal('drive.list'), data: z.object({}).strict() })
    .strict(),
  z
    .object({
      operation: z.literal('drive.readText'),
      data: z.object({ fileId: id }).strict(),
    })
    .strict(),
  z
    .object({
      operation: z.literal('docs.read'),
      data: z.object({ fileId: id }).strict(),
    })
    .strict(),
  z
    .object({
      operation: z.literal('gmail.list'),
      data: z
        .object({ query: z.string().max(500).default('newer_than:7d') })
        .strict(),
    })
    .strict(),
  z
    .object({
      operation: z.literal('gmail.read'),
      data: z.object({ messageId: id }).strict(),
    })
    .strict(),
]);
export type GoogleWrite = z.infer<typeof writeInput>;
export type GoogleRead = z.infer<typeof readInput>;
