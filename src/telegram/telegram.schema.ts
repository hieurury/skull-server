import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import type { ChatMessage } from '../types/types';
@Schema({ timestamps: true })
export class TelegramLink extends Document {
  @Prop({ required: true }) botId: string;
  @Prop({ required: true }) telegramUserId: string;
  @Prop({ type: Types.ObjectId, required: true }) accountId: Types.ObjectId;
  @Prop({ default: true }) active: boolean;
  @Prop({
    type: [
      {
        role: { type: String, enum: ['user', 'assistant'], required: true },
        content: { type: String, required: true },
        _id: false,
      },
    ],
    default: [],
  })
  history: ChatMessage[];
}
export const TelegramLinkSchema = SchemaFactory.createForClass(TelegramLink);
TelegramLinkSchema.index({ botId: 1, telegramUserId: 1 }, { unique: true });
TelegramLinkSchema.index({ botId: 1, accountId: 1 }, { unique: true });
@Schema()
export class TelegramLinkCode extends Document {
  @Prop({ required: true, unique: true }) codeHash: string;
  @Prop({ required: true }) botId: string;
  @Prop({ required: true }) telegramUserId: string;
  @Prop({ type: Types.ObjectId, required: true }) accountId: Types.ObjectId;
  @Prop({ required: true }) expiresAt: Date;
}
export const TelegramLinkCodeSchema =
  SchemaFactory.createForClass(TelegramLinkCode);
TelegramLinkCodeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
@Schema()
export class TelegramReceipt extends Document {
  @Prop({ required: true }) botId: string;
  @Prop({ required: true }) updateId: number;
  @Prop({ required: true }) expiresAt: Date;
}
export const TelegramReceiptSchema =
  SchemaFactory.createForClass(TelegramReceipt);
TelegramReceiptSchema.index({ botId: 1, updateId: 1 }, { unique: true });
TelegramReceiptSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
@Schema()
export class TelegramCursor extends Document {
  @Prop({ required: true, unique: true }) botId: string;
  @Prop({ default: 0 }) offset: number;
}
export const TelegramCursorSchema =
  SchemaFactory.createForClass(TelegramCursor);
