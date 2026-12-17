import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
@Schema({ timestamps: true })
export class MailJob extends Document {
  @Prop({ required: true, select: false }) encryptedPayload: string;
  @Prop({ required: true, index: true }) accountId: string;
  @Prop({ required: true }) kind: string;
  @Prop({ index: true }) binding?: string;
  @Prop({ default: 'pending', index: true }) status: string;
  @Prop({ default: 0 }) attempts: number;
  @Prop({ required: true, index: true }) nextAttemptAt: Date;
  @Prop() leaseUntil?: Date;
  @Prop() leaseId?: string;
  @Prop({ required: true }) expiresAt: Date;
  @Prop() providerId?: string;
  @Prop() errorCode?: string;
  @Prop({ required: true, expires: 0 }) purgeAt: Date;
}
export const MailJobSchema = SchemaFactory.createForClass(MailJob);
MailJobSchema.index({ status: 1, nextAttemptAt: 1, leaseUntil: 1 });
@Schema()
export class RecoveryLimit extends Document {
  @Prop({ required: true, unique: true }) key: string;
  @Prop({ required: true }) count: number;
  @Prop({ required: true, expires: 0 }) expiresAt: Date;
}
export const RecoveryLimitSchema = SchemaFactory.createForClass(RecoveryLimit);
