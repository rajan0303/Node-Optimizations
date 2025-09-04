import { model, Schema } from "mongoose";

const ProfileSchema = new Schema({
  age: {
    type: Number,
  },
  address: {
    type: String,
  },
  preferences: {
    theme: {
      type: String,
    }
  },
}, { _id: false });

const UserSchema = new Schema({
  name: {
    type: String,
    required: true
  },
  email: {
    type: String,
    required: true
  },
  role: {
    type: String,
    default: "user"
  },
  profile: ProfileSchema
}, 
{ timestamps: true });

/**
 * 🚀 OPTIMIZATION 1: INDEXING
 * 
 * STEP 1: Test without indexes first
 * - Hit: GET /api/users/indexing-demo
 * - Note the execution time
 * 
 * STEP 2: Uncomment the indexes below and restart server
 * - Hit: GET /api/users/indexing-demo
 * - Compare the execution time difference!
 */

UserSchema.index({ email: 1 }, { unique: true });
UserSchema.index({ role: 1 });

// Additional practical compound indexes for real-world scenarios
UserSchema.index({ role: 1, createdAt: -1 }); // Role + newest first (admin users by creation date)
UserSchema.index({ "profile.age": 1, role: 1 }); // Profile age + role (nested field compound)
UserSchema.index({ role: 1, "profile.preferences.theme": 1 }); // Role + theme preference
UserSchema.index({ email: 1, role: 1 }); // Email + role (user lookup by email and role) 

export const UserModel = model("User", UserSchema);

 
