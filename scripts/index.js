import dotenv from "dotenv";
import mongoose from "mongoose";
import { faker } from "@faker-js/faker";
import { UserModel } from "../models/index.js";
dotenv.config();

const seed = async () => {
  await mongoose.connect(process.env.MONGODB_URI);
  console.log("Connected to MongoDB");
  
  const bulk = [];
  for (let i = 0; i < 10000; i++) {
    bulk.push({
      name: faker.person.fullName(),
      email: faker.internet.email().toLowerCase(),
      role: faker.helpers.arrayElement(["user", "admin"]),
      profile: {
        age: faker.number.int({ min: 18, max: 80 }),
        address: faker.location.streetAddress(),
        preferences: { theme: faker.helpers.arrayElement(["dark", "light"]) }
      }
    });
  }
  const resultDetails = await UserModel.insertMany(bulk);
  console.log("Seeded data added successfully", resultDetails);
  await mongoose.disconnect();
  console.log("Disconnected from MongoDB");
};


seed().catch(err => {
  console.error(err);
  process.exit(1);
});