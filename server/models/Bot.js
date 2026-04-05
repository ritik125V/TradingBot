import mongoose from "mongoose";

const botSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    unique: true
  },
  work: {
    type: String,
    required: true
  },
  efficiency: {
    type: Number,
    required: true,
    default: 1.0,
    min: 0.0,
    max: 1.0
  }
}, { timestamps: true });

const Bot = mongoose.model("Bot", botSchema);
export default Bot;
