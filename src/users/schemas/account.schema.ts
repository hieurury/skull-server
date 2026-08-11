import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

@Schema({ timestamps: true })
export class Account extends Document {
  @Prop({ required: true, unique: true })
  username: string;

  @Prop({ required: true })
  password?: string;

  @Prop({ default: true })
  is_active: boolean;
}

export const AccountSchema = SchemaFactory.createForClass(Account);
