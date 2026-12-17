import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
@Schema({ timestamps: true })
export class ManagedAgent {
  @Prop({ required: true, unique: true }) name: string;
  @Prop({ default: true }) enabled: boolean;
  @Prop({ required: true }) provider: string;
  @Prop({ required: true }) model: string;
  @Prop({ default: true }) fallback: boolean;
  @Prop({ default: '' }) instructions: string;
}
export const ManagedAgentSchema = SchemaFactory.createForClass(ManagedAgent);
@Schema({ timestamps: true })
export class AdminAudit extends Document {
  @Prop({ required: true }) actor: string;
  @Prop({ required: true }) action: string;
  @Prop({ required: true }) target: string;
}
export const AdminAuditSchema = SchemaFactory.createForClass(AdminAudit);
