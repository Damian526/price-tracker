import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type RefreshSessionDocument = HydratedDocument<RefreshSession>;

@Schema({ timestamps: true })
export class RefreshSession {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  // Groups all rotated tokens from ONE login device/browser together
  @Prop({ required: true, index: true })
  familyId: string;

  // SHA-256 hash of the opaque refresh token (do not store in plain text token)
  @Prop({ required: true, unique: true, index: true })
  tokenHash: string;

  // Helps detect stolen-token replay attacks
  @Prop({ default: false })
  isUsed: boolean;

  @Prop({ required: true, index: { expires: 0 } })
  expiresAt: Date;

  @Prop({ default: 'web', enum: ['web', 'mobile'] })
  clientType: 'web' | 'mobile';
}

export const RefreshSessionSchema = SchemaFactory.createForClass(RefreshSession);
