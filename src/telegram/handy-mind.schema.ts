import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
@Schema({ timestamps: true })
export class HandyMemory extends Document {
  @Prop({ required: true }) accountId: string;
  @Prop({ required: true }) room: string;
  @Prop({
    type: [
      {
        text: String,
        kind: String,
        createdAt: Date,
        expiresAt: Date,
        _id: false,
      },
    ],
    default: [],
  })
  facts: Array<{
    text: string;
    kind: string;
    createdAt: Date;
    expiresAt?: Date;
  }>;
  @Prop({ default: '' }) summary: string;
  @Prop({ default: 'neutral' }) mood: string;
  @Prop({ default: 0 }) intensity: number;
  @Prop() lastTurnAt?: Date;
  @Prop({ default: 0 }) turns: number;
}
export const HandyMemorySchema = SchemaFactory.createForClass(HandyMemory);
HandyMemorySchema.index({ accountId: 1, room: 1 }, { unique: true });
