import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

@Schema({ timestamps: true })
export class Permission extends Document {
  @Prop({ required: true, unique: true })
  level: number;

  @Prop({ required: true })
  tokens: number;

  @Prop({ required: true })
  request: number;

  @Prop({ required: true, enum: ['day', 'never'] })
  reset: string;
}

export const PermissionSchema = SchemaFactory.createForClass(Permission);
