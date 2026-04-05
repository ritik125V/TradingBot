import mongoose from "mongoose";

const tradeEventSchema = new mongoose.Schema({
  stock: { type: String, required: true },
  livePrice: { type: Number, required: true },
  
  agentDecisions: [{
    botName: String,
    call: String,
    confidence: Number,
    quantity: Number,
    reason: String
  }],
  
  finalConsensus: {
    call: String,
    quantity: Number,
    reason: String,
    totalVolume: Number,
    phLevel: Number,
  }

}, { timestamps: true });

const TradeEvent = mongoose.model("TradeEvent", tradeEventSchema);
export default TradeEvent;
