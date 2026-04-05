import mongoose from "mongoose";

const walletSchema = new mongoose.Schema({
  amount: {
    type: Number,
    required: true,
    default: 1000,
  },
  currency: {
    type: String,
    required: true,
    default: "USD",
  },
  holdings: {
    type: [{
      stock: String,
      quantity: Number,
      avgPrice: Number
    }],
    default: []
  }
}, { timestamps: true });

const Wallet = mongoose.model("Wallet", walletSchema);
export default Wallet;
