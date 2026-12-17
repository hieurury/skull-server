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

@Schema({ timestamps: true })
export class TelegramConversation extends Document {
  @Prop() accountId?: string;
  @Prop({ required: true }) botId: string;
  @Prop({ required: true }) chatId: string;
  @Prop({ required: true }) telegramUserId: string;
  @Prop({ type: [{ role: String, content: String, _id: false }], default: [] })
  history: ChatMessage[];
  @Prop() lastStickerAt?: Date;
  @Prop() mood?: string;
  @Prop({
    type: {
      confirmation: String,
      expiresAt: Date,
      messageId: Number,
      _id: false,
    },
  })
  pendingAction?: { confirmation: string; expiresAt: Date; messageId?: number };
}
export const TelegramConversationSchema =
  SchemaFactory.createForClass(TelegramConversation);
TelegramConversationSchema.index(
  { botId: 1, chatId: 1, telegramUserId: 1 },
  { unique: true },
);

/** Durable transport inbox. Running mutations are never blindly replayed after a crash. */
@Schema({ timestamps: true })
export class TelegramInbox extends Document {
  @Prop({ required: true }) botId: string;
  @Prop({ required: true }) updateId: number;
  @Prop({ required: true }) chatKey: string;
  @Prop({ type: Object, required: true, select: false }) payload: object;
  @Prop({
    enum: ['pending', 'processing', 'done', 'uncertain'],
    default: 'pending',
  })
  status: string;
  @Prop() leaseUntil?: Date;
  @Prop({ required: true }) expiresAt: Date;
}
export const TelegramInboxSchema = SchemaFactory.createForClass(TelegramInbox);
TelegramInboxSchema.index({ botId: 1, updateId: 1 }, { unique: true });
TelegramInboxSchema.index({ botId: 1, status: 1, updateId: 1 });
TelegramInboxSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
