import mongoose from "mongoose";
import dotenv from "dotenv";
import Wallet from "./models/Wallet.js";
import Bot from "./models/Bot.js";
import BotDecision from "./models/BotDecision.js";
import Portfolio from "./models/Portfolio.js";
import Transaction from "./models/Transaction.js";

import TradeEvent from "./models/TradeEvent.js";

dotenv.config();

const MONGO_URI = process.env.MONGO_URI || "mongodb://localhost:27017/tradingbot";

async function seedData() {
  try {
    await mongoose.connect(MONGO_URI);
    console.log("Connected to MongoDB");

    // Clear old conflicting data
    await Wallet.deleteMany({});
    await Bot.deleteMany({});
    await BotDecision.deleteMany({});
    await Portfolio.deleteMany({});
    await Transaction.deleteMany({});
    await TradeEvent.deleteMany({});
    console.log("Cleared all old database records");

    // Create initial Wallet
    await Wallet.create({ amount: 1000, currency: "USD", holdings: [] });
    console.log("Created initial Wallet with $1,000 USD");

    // Create Bots
    await Bot.create({ name: "Gemini", work: "Analyzes charts and historical patterns using Gemini API", efficiency: 1.0 });
    await Bot.create({ name: "Grok", work: "Aggressive and trending models checking recent sentiment", efficiency: 1.0 });
    await Bot.create({
      name: "OpenRouter",
      work: "Routes prompts to models via OpenRouter (set OPENROUTER_API_KEY and OPENROUTER_MODEL)",
      efficiency: 1.0,
    });
    console.log("Successfully registered Gemini, Grok, and OpenRouter bots");

    console.log("Database Seeded Successfully! Run 'npm start' now.");
    process.exit(0);
  } catch (error) {
    console.error("Seeding failed", error);
    process.exit(1);
  }
}

seedData();
