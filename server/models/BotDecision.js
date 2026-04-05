import mongoose from "mongoose";

const botDecisionSchema = new mongoose.Schema({
  botId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Bot",
    required: true
  },
  stock: {
    type: String,
    required: true
  },
  call: {
    type: String,
    enum: ["BUY", "SELL", "HOLD"],
    required: true
  },
  confidence: {
    type: Number,
    required: true
  },
  quantity: {
    type: Number,
    required: true
  },
  reason: {
    type: String
  }
}, { timestamps: true });

const BotDecision = mongoose.model("BotDecision", botDecisionSchema);
export default BotDecision;
