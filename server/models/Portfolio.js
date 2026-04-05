import mongoose from "mongoose";

const portfolioSchema = new mongoose.Schema({
  totalValue: {
    type: Number,
    required: true
  },
  pnlDifference: {
    type: Number,
    required: true,
    default: 0
  },
  stock: {
    type: String,
  },
  livePrice: {
    type: Number,
  }
}, { timestamps: true });

const Portfolio = mongoose.model("Portfolio", portfolioSchema);
export default Portfolio;
