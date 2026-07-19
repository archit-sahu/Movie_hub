import mongoose from "mongoose";

const userSchema = mongoose.Schema({
  username: { type: String, required: true },
  email: { type: String, required: true },
  password: { type: String, required: true },
  isVerified: { type: Boolean, default: false },
  otpCodeHash: { type: String, default: null },
  otpExpiresAt: { type: Date, default: null },
  otpPurpose: {
    type: String,
    enum: ["signup", "login", null],
    default: null,
  },
  otpLastSentAt: { type: Date, default: null },
});

const User = mongoose.models.User || mongoose.model("User", userSchema);

export default User;
