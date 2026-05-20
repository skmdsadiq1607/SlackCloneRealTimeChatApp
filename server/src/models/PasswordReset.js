import mongoose from 'mongoose';

const passwordResetSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  codeHash: { type: String, required: true },
  expiresAt: { type: Date, required: true, index: { expires: 0 } },
  verifiedAt: { type: Date, default: null },
  usedAt: { type: Date, default: null }
}, { timestamps: true });

export default mongoose.model('PasswordReset', passwordResetSchema);
