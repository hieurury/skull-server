import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type TaskType = 'work' | 'schedule';
export type TaskStatus = 'pending' | 'in_progress' | 'completed' | 'skipped';
export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';

export class LocationDto {
  name?: string;
  address?: string;
  latitude?: number;
  longitude?: number;
}

@Schema({ timestamps: true })
export class Task extends Document {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ required: true, trim: true })
  title: string;

  @Prop({ default: '' })
  description?: string;

  @Prop({ required: true, enum: ['work', 'schedule'], default: 'work', index: true })
  type: TaskType;

  @Prop({ required: true, enum: ['pending', 'in_progress', 'completed', 'skipped'], default: 'pending', index: true })
  status: TaskStatus;

  @Prop({ enum: ['low', 'medium', 'high', 'urgent'], default: 'medium' })
  priority: TaskPriority;

  @Prop({ type: Date, default: null, index: true })
  scheduledDate?: Date | null;

  @Prop({ type: String, default: null })
  startTime?: string | null; // e.g. "09:00" hoặc ISO string

  @Prop({ type: String, default: null })
  endTime?: string | null; // e.g. "11:30" hoặc ISO string

  @Prop({ type: Date, default: null })
  completedDate?: Date | null;

  @Prop({
    type: {
      name: { type: String, default: '' },
      address: { type: String, default: '' },
      latitude: { type: Number, default: null },
      longitude: { type: Number, default: null },
    },
    default: null,
    _id: false,
  })
  location?: LocationDto | null;

  @Prop({ type: Types.ObjectId, ref: 'Plan', default: null, index: true })
  planId?: Types.ObjectId | null;

  @Prop({ type: [Number], default: [] })
  reminders?: number[]; // Số phút nhắc nhở trước, ví dụ [15, 60]
}

export const TaskSchema = SchemaFactory.createForClass(Task);

// Indexes cho query tối ưu
TaskSchema.index({ userId: 1, type: 1, status: 1 });
TaskSchema.index({ userId: 1, scheduledDate: 1 });
