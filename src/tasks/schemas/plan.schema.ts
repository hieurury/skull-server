import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type PlanStatus = 'active' | 'completed' | 'archived';

export class PlanItem {
  @Prop({ type: Types.ObjectId, ref: 'Task', required: true })
  taskId: Types.ObjectId;

  @Prop({ type: Number, default: 0 })
  order: number;

  @Prop({ type: String, enum: ['pending', 'in_progress', 'completed', 'skipped'], default: 'pending' })
  status: string;

  @Prop({ type: String, default: '' })
  note?: string;
}

@Schema({ timestamps: true })
export class Plan extends Document {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ required: true, trim: true })
  title: string;

  @Prop({ default: '' })
  description?: string;

  @Prop({ required: true, enum: ['active', 'completed', 'archived'], default: 'active', index: true })
  status: PlanStatus;

  @Prop({ type: Date, default: null })
  startDate?: Date | null;

  @Prop({ type: Date, default: null })
  targetDate?: Date | null;

  @Prop({
    type: [
      {
        taskId: { type: Types.ObjectId, ref: 'Task', required: true },
        order: { type: Number, default: 0 },
        status: { type: String, enum: ['pending', 'in_progress', 'completed', 'skipped'], default: 'pending' },
        note: { type: String, default: '' },
      },
    ],
    default: [],
  })
  items: PlanItem[];
}

export const PlanSchema = SchemaFactory.createForClass(Plan);

PlanSchema.index({ userId: 1, status: 1 });
