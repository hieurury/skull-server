import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

@Schema({ timestamps: true })
export class User extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Account', required: true, unique: true })
  accountId: Types.ObjectId;

  @Prop({ required: true })
  name: string;

  @Prop()
  gender: string;

  @Prop()
  description: string;

  @Prop({ required: true })
  permission_level: number;
}

export const UserSchema = SchemaFactory.createForClass(User);
