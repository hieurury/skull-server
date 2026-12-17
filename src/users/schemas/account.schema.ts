import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

@Schema({ timestamps: true })
export class Account extends Document {
  @Prop({ required: true, unique: true })
  username: string;

  @Prop({ required: true })
  password?: string;

  @Prop({ default: 0 })
  authVersion: number;

  @Prop({ select: false }) recoveryEmail?: string;
  @Prop({ select: false }) recoveryEmailVerifiedAt?: Date;
  @Prop({ select: false }) pendingRecoveryEmail?: string;
  @Prop({ select: false }) pendingRecoveryDigest?: string;
  @Prop({ select: false }) pendingRecoveryExpiresAt?: Date;
  @Prop({ select: false }) pendingRecoveryVersion?: number;

  @Prop({ default: true })
  is_active: boolean;
}

export const AccountSchema = SchemaFactory.createForClass(Account);

AccountSchema.index(
  { recoveryEmail: 1 },
  {
    unique: true,
    partialFilterExpression: { recoveryEmail: { $type: 'string' } },
  },
);
