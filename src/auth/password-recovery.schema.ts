import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
@Schema({ timestamps: true })
export class PasswordRecovery extends Document {
  @Prop({ required: true, unique: true }) digest: string;
  @Prop({ required: true }) accountId: string;
  @Prop({ required: true }) version: number;
  @Prop({ select: false }) recoveryEmail?: string;
  @Prop({ required: true, expires: 0 }) expiresAt: Date;
}
export const PasswordRecoverySchema =
  SchemaFactory.createForClass(PasswordRecovery);
