import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

@Schema({ timestamps: true })
export class Usage extends Document {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, unique: true })
  userId: Types.ObjectId;

  @Prop({ required: true })
  tokens_per_day: number;

  @Prop({ required: true })
  request_per_day: number;

  @Prop({ default: 0 })
  current_tokens: number;

  @Prop({ default: 0 })
  current_request: number;

  @Prop({ type: Date, default: Date.now })
  last_reset: Date;
}

export const UsageSchema = SchemaFactory.createForClass(Usage);
