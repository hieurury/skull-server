import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types, Schema as MongooseSchema } from 'mongoose';
@Schema({ timestamps: true })
export class GoogleConnection extends Document {
  @Prop({ type: MongooseSchema.Types.ObjectId, required: true, unique: true })
  ownerUserId: Types.ObjectId;
  @Prop({ unique: true, sparse: true }) googleSubject?: string;
  @Prop({ enum: ['pending', 'connected'], default: 'pending' }) status:
    'pending' | 'connected';
  @Prop({ select: false }) oauthGeneration: string;
  @Prop() email?: string;
  @Prop({ type: [String], required: true }) scopes: string[];
  @Prop({ select: false }) encryptedRefreshToken?: string;
}
export const GoogleConnectionSchema =
  SchemaFactory.createForClass(GoogleConnection);
@Schema()
export class GoogleOAuthState extends Document {
  @Prop({ required: true, unique: true }) stateHash: string;
  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  ownerUserId: Types.ObjectId;
  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  ownerAccountId: Types.ObjectId;
  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  connectionId: Types.ObjectId;
  @Prop({ required: true, select: false }) encryptedVerifier: string;
  @Prop({ required: true }) nonce: string;
  @Prop({ type: [String], required: true }) requestedScopes: string[];
  @Prop({ required: true }) expiresAt: Date;
}
export const GoogleOAuthStateSchema =
  SchemaFactory.createForClass(GoogleOAuthState);
GoogleOAuthStateSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

@Schema({ timestamps: true })
export class GoogleAction extends Document {
  @Prop({ enum: ['low', 'normal', 'important', 'critical'], default: 'normal' })
  impact: string;
  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  ownerUserId: Types.ObjectId;
  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  ownerAccountId: Types.ObjectId;
  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  connectionId: Types.ObjectId;
  @Prop({ required: true, unique: true }) confirmationHash: string;
  @Prop({ required: true, select: false }) encryptedPayload: string;
  @Prop({ select: false }) encryptedResult?: string;
  @Prop({ required: true }) operation: string;
  @Prop({
    enum: ['pending', 'executing', 'succeeded', 'uncertain', 'cancelled'],
    default: 'pending',
  })
  status: string;
  @Prop({ required: true }) expiresAt: Date;
}
export const GoogleActionSchema = SchemaFactory.createForClass(GoogleAction);
GoogleActionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
