import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

@Schema({ _id: false })
export class WorkspaceMember {
  @Prop({ type: Types.ObjectId, required: true }) userId: Types.ObjectId;
  @Prop({ enum: ['admin', 'member'], required: true }) role: 'admin' | 'member';
}
const memberSchema = SchemaFactory.createForClass(WorkspaceMember);
@Schema({ timestamps: true })
export class Workspace extends Document {
  @Prop({ enum: ['personal', 'group'], required: true }) type:
    'personal' | 'group';
  @Prop({ required: true }) name: string;
  @Prop({ type: Types.ObjectId, required: true, index: true })
  ownerId: Types.ObjectId;
  @Prop({ type: Types.ObjectId }) personalOwnerId?: Types.ObjectId;
  @Prop({ type: [memberSchema], default: [] }) members: WorkspaceMember[];
}
export const WorkspaceSchema = SchemaFactory.createForClass(Workspace);
WorkspaceSchema.index({ personalOwnerId: 1 }, { unique: true, sparse: true });
WorkspaceSchema.index({ 'members.userId': 1 });
