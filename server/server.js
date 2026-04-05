import express from "express";
import mongoose from "mongoose";
import cors from "cors";
import dotenv from "dotenv";
import Wallet from "./models/Wallet.js";
import Transaction from "./models/Transaction.js";
import Bot from "./models/Bot.js";
import BotDecision from "./models/BotDecision.js";
import Portfolio from "./models/Portfolio.js";
import TradeEvent from "./models/TradeEvent.js";
import { executeTrade, evaluateDecisions } from "./Core/index.js";
import yahooFinancePkg from "yahoo-finance2";
const yahooFinance = new yahooFinancePkg();

dotenv.config();

const BOT_WORK_BLURBS = {
  Gemini: "Google Gemini — chart and pattern analysis",
  Grok: "Groq Llama — momentum and sentiment",
  OpenRouter: "OpenRouter-routed LLM",
};

async function ensureBotByName(name) {
  if (!name || typeof name !== "string") return null;
  let bot = await Bot.findOne({ name });
  if (bot) return bot;
  try {
    bot = await Bot.create({
      name,
      work: BOT_WORK_BLURBS[name] || `Auto-registered trading model: ${name}`,
      efficiency: 1.0,
    });
    console.log(`Auto-registered bot for efficiency tracking: ${name}`);
  } catch (e) {
    if (e.code === 11000) {
      bot = await Bot.findOne({ name });
    } else {
      throw e;
    }
  }
  return bot;
}

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

mongoose.connect(process.env.MONGO_URI || "mongodb://localhost:27017/tradingbot")
.then(async () => {
  console.log("MongoDB connected");
  // Seed wallet
  const existingWallet = await Wallet.findOne();
  if (!existingWallet) {
    await Wallet.create({ amount: 1000, currency: "USD" });
    console.log("Seeded initial wallet");
  }
  // Seed Bots
  const botsCount = await Bot.countDocuments();
  if (botsCount === 0) {
    await Bot.create({ name: "Gemini", work: "Analyzes charts and historical patterns using Gemini API", efficiency: 1.0 });
    await Bot.create({ name: "Grok", work: "Aggressive and trending models checking recent sentiment", efficiency: 1.0 });
    await Bot.create({
      name: "OpenRouter",
      work: "Routes prompts to models via OpenRouter (set OPENROUTER_API_KEY and OPENROUTER_MODEL)",
      efficiency: 1.0,
    });
    console.log("Seeded initial Bots");
  } else if (!(await Bot.findOne({ name: "OpenRouter" }))) {
    await Bot.create({
      name: "OpenRouter",
      work: "Routes prompts to models via OpenRouter (set OPENROUTER_API_KEY and OPENROUTER_MODEL)",
      efficiency: 1.0,
    });
    console.log("Added OpenRouter bot to existing database");
  }
})
.catch(err => console.log("MongoDB connection error:", err));


app.get("/api/wallet", async (req, res) => {
  try {
    const wallet = await Wallet.findOne();
    const transactions = await Transaction.find().sort({ date: -1 }).limit(15);
    const portfolioHistory = await Portfolio.find().sort({ createdAt: -1 }).limit(30);
    const bots = await Bot.find({});
    const tradeEvents = await TradeEvent.find().sort({ createdAt: -1 }).limit(10);
    
    let liveBtcPrice = 0;
    try {
       const btcQuote = await yahooFinance.quote("BTC-USD");
       if (btcQuote && btcQuote.regularMarketPrice) liveBtcPrice = btcQuote.regularMarketPrice;
    } catch (e) { console.log("Failed btc pull"); }

    // Calculate live portfolio value continuously
    let liveTotalValue = wallet.amount;
    for (let h of wallet.holdings) {
        if (h.stock === "BTC-USD" && liveBtcPrice > 0) {
            liveTotalValue += (h.quantity * liveBtcPrice);
        } else {
            try {
                const quote = await yahooFinance.quote(h.stock);
                if (quote && quote.regularMarketPrice) {
                    liveTotalValue += (h.quantity * quote.regularMarketPrice);
                }
            } catch (e) {
                liveTotalValue += (h.quantity * h.avgPrice);
            }
        }
    }
    
    res.json({
      success: true,
      data: { wallet, transactions, portfolioHistory, bots, liveTotalValue, liveBtcPrice, tradeEvents }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});


app.post("/api/trade", async (req, res) => {
  const { period = 30, stock } = req.body;
  if (!stock) return res.status(400).json({ success: false, error: "Stock symbol is required" });

  try {
    const wallet = await Wallet.findOne();
    if (!wallet) return res.status(404).json({ success: false, error: "Wallet not found" });

    // 1. Fetch live stock price
    let livePrice = 100;
    try {
      const quote = await yahooFinance.quote(stock);
      if (quote && quote.regularMarketPrice) livePrice = quote.regularMarketPrice;
    } catch (e) { console.log("Failed to fetch live price, defaulting to 100", e.message); }

    // 2. Calculate PNL and save Portfolio
    let heldQuantity = 0;
    const currentHolding = wallet.holdings.find(h => h.stock === stock);
    if (currentHolding) {
        heldQuantity = currentHolding.quantity;
    }

    const currentTotalValue = wallet.amount + (heldQuantity * livePrice);
    
    // recent Portfolio to compare
    const lastPortfolio = await Portfolio.findOne().sort({ createdAt: -1 });
    let pnlDiff = 0;
    
    if (lastPortfolio) {
        pnlDiff = currentTotalValue - lastPortfolio.totalValue;
        
        // 3. Update Bot Efficiencies
        if (pnlDiff !== 0) {
            // Get last decisions
            const lastDecisions = await BotDecision.find().sort({ createdAt: -1 }).limit(5); // Roughly the latest batch
            for (let decision of lastDecisions) {
                const botDoc = await Bot.findById(decision.botId);
                if (botDoc) {
                    if (pnlDiff > 0) {
                       // Price went up & we made money: reward BUY
                       if (decision.call === "BUY") botDoc.efficiency = Math.min(1.0, botDoc.efficiency + 0.01);
                       else if (decision.call === "SELL") botDoc.efficiency = Math.max(0.0, botDoc.efficiency - 0.01);
                    } else {
                       // We lost money: penalize BUY, reward SELL
                       if (decision.call === "BUY") botDoc.efficiency = Math.max(0.0, botDoc.efficiency - 0.01);
                       else if (decision.call === "SELL") botDoc.efficiency = Math.min(1.0, botDoc.efficiency + 0.01);
                    }
                    await botDoc.save();
                }
            }
        }
    }

    // Save current snapshot
    await Portfolio.create({
       totalValue: currentTotalValue,
       pnlDifference: pnlDiff,
       stock: stock,
       livePrice: livePrice
    });

    // 4. Run bots
    const wallet_data = { amount: wallet.amount, currency: wallet.currency };
    const rawDecisions = await executeTrade(period, stock, wallet_data); // Array of { botName, call, confidence, quantity, reason }
    
    const enrichedDecisions = [];

    for (const d of rawDecisions) {
        const botRecord = await ensureBotByName(d.botName);
        if (!botRecord) continue;

        d.efficiency = botRecord.efficiency;

        await BotDecision.create({
            botId: botRecord._id,
            stock: stock,
            call: d.call || "HOLD",
            confidence: d.confidence || 0,
            quantity: d.quantity || 1,
            reason: d.reason || ""
        });
        enrichedDecisions.push(d);
    }

    // 5. Evaluate final decision
    const finalDecision = evaluateDecisions(enrichedDecisions);

    // 6. Execute Mock Trade (with Risk Clamp)
    if (finalDecision.call === "BUY" || finalDecision.call === "SELL") {
        let tradeQuantity = finalDecision.quantity > 0 ? finalDecision.quantity : 1; 
        
        if (finalDecision.call === "BUY") {
            const maxSpend = wallet.amount * 0.10; // 10% risk limit
            const maxQuantity = maxSpend / livePrice;
            if (tradeQuantity > maxQuantity) {
                tradeQuantity = maxQuantity; // Clamp
                finalDecision.reason += ` (Clamped to 10% max bankroll spend: ${tradeQuantity.toFixed(6)})`;
            }
            finalDecision.quantity = tradeQuantity;

            if (wallet.amount >= (livePrice * tradeQuantity) && tradeQuantity > 0.0001) {
                wallet.amount -= (livePrice * tradeQuantity);
                
                let holding = wallet.holdings.find(h => h.stock === stock);
                if (holding) {
                    const totalCost = (holding.quantity * holding.avgPrice) + (tradeQuantity * livePrice);
                    holding.quantity += tradeQuantity;
                    holding.avgPrice = totalCost / holding.quantity;
                } else {
                    wallet.holdings.push({ stock, quantity: tradeQuantity, avgPrice: livePrice });
                }

                await new Transaction({ type: "BUY", quantity: tradeQuantity, price: livePrice, currency: "USD", stock, initial_walletBalance: wallet.amount }).save();
                await wallet.save();
            } else {
                finalDecision.reason += " (Trade skipped: Insufficient funds)";
            }
            
        } else if (finalDecision.call === "SELL") {
            const maxSell = heldQuantity * 0.50; // 50% max dump limit
            if (tradeQuantity > maxSell) {
                tradeQuantity = maxSell;
                finalDecision.reason += ` (Clamped to 50% max sell limit: ${tradeQuantity.toFixed(6)})`;
            }
            finalDecision.quantity = tradeQuantity;

            if (heldQuantity > 0 && tradeQuantity > 0.0001) {
                wallet.amount += (livePrice * tradeQuantity);
                
                let holding = wallet.holdings.find(h => h.stock === stock);
                if (holding) {
                    holding.quantity -= tradeQuantity;
                    if (holding.quantity <= 0) {
                        wallet.holdings = wallet.holdings.filter(h => h.stock !== stock);
                    }
                }

                await new Transaction({ type: "SELL", quantity: tradeQuantity, price: livePrice, currency: "USD", stock, initial_walletBalance: wallet.amount }).save();
                await wallet.save();
            } else {
                finalDecision.reason += " (Trade skipped: Insufficient holdings)";
            }
        }
    }

    // Save Trade Event Wrapper
    await TradeEvent.create({
        stock: stock,
        livePrice: livePrice,
        agentDecisions: enrichedDecisions.map(d => ({
            botName: d.botName, call: d.call, confidence: d.confidence, quantity: d.quantity, reason: d.reason
        })),
        finalConsensus: {
            call: finalDecision.call,
            quantity: finalDecision.quantity,
            reason: finalDecision.reason,
            totalVolume: (finalDecision.quantity > 0) ? finalDecision.quantity * livePrice : 0,
            phLevel: typeof finalDecision.phLevel === "number" ? finalDecision.phLevel : undefined,
        }
    });

    res.json({
      success: true,
      data: {
        portfolioPnlDiff: pnlDiff,
        livePrice,
        decisions: enrichedDecisions,
        finalDecision,
        updatedWallet: wallet
      }
    });
  } catch (error) {
    console.error("Trade execution failed:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
