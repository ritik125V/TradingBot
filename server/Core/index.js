import { time } from "node:console";
import { GeminiBot , GrokBot } from "../AIBots/index.js";
import yahooFinance from "yahoo-finance2";

// default - current wallet + most recent transactions  details-A
// give A to both bots with current market data + news -> should buy or sell or hold 
// both agree -> decision is made and one agree -> we'll see

const HistoricData = new yahooFinance();

const enhancedDataPrompt = `
Stock data keys:
px = price
chgPct = daily % change
rv = relative volume (vs 5-bar avg)

rsi = RSI(14)
stoch = Stochastic %K
ml/ms/mh = MACD line / signal / histogram

atr = ATR(14)
atrPct = ATR as % of price

bbu/bbm/bbl = Bollinger Bands (upper/mid/lower)
bpct = Bollinger % (0 = lower band, 100 = upper band)

s5/s10/s20 = SMA (5 / 10 / 20)
e9 = EMA(9)

sup/res = 10-bar support / resistance

trend:
- slope5 = 5-bar price slope %
- maAlign = 1 (bullish), 0 (mixed), -1 (bearish)

levels = [stop2x, stop1x, price, t1, t2, t3] (based on ATR)

Signals format:
"INDICATOR:VALUE:BIAS"
`;
let base_prompt =  `
You are an AI trading assistant.

Analyze the given stock data and decide the next action.

Return ONLY valid JSON in this format:
{
  "call": "BUY | SELL | HOLD",
  "confidence": 0-1,
  "reason": "short explanation"
}

i will provide you with some more pre anaylyse enhanced data which contain some field which are these - 
${ enhancedDataPrompt }


Rules:
- Use indicators + recent price action
- Resolve conflicting signals
- Consider risk (ATR, volatility)
- Do NOT return anything except JSON

DATA:

Enhanced Data:


Recent Raw Data (last 5 candles):


Wallet Data:


Transaction History:

`;
function getDateRange(days) {
  const now = new Date();
  const past = new Date();

  past.setDate(now.getDate() - days);

  return {
    from: past.toISOString().split("T")[0],
    to: now.toISOString().split("T")[0]
  };
}
async function getHistorical(stock , from , to , interval) {
  const result = await HistoricData.historical(stock, {
    period1: from,
    period2: to,
    interval: interval ? interval : "1d",
  });
    return result
}


const Sample_Walleret ={
    amount : 1000,
    currency : "INR"
}

const Sample_Transaction = {
    type : "buy",
    quantity : 2,
    price : 100,    
    currency : "INR",
    stock : "AAPL",
    date : "2024-06-01",
    initial_walletBalance : 1000,
}

async function getStockData(stock) {
  const now = Math.floor(Date.now() / 1000);
  const oneMonthAgo = now - (30 * 24 * 60 * 60);

  const res = await fetch(
    `https://finnhub.io/api/v1/stock/candle?symbol=${stock}&resolution=D&from=${oneMonthAgo}&to=${now}&token=${process.env.FINNHUB_API_KEY}`
  );

  const data = await res.json();
  console.log("data:", data);
}

function FormatHistoricalData(data) {
  // ── Helpers ──────────────────────────────────────────────
  const closes  = data.map(d => d.close);
  const highs   = data.map(d => d.high);
  const lows    = data.map(d => d.low);
  const volumes = data.map(d => d.volume);

  function sma(arr, period) {
    return arr.map((_, i) =>
      i < period - 1 ? null
        : arr.slice(i - period + 1, i + 1).reduce((a, b) => a + b, 0) / period
    );
  }

  function ema(arr, period) {
    const k = 2 / (period + 1);
    const out = Array(arr.length).fill(null);
    let started = false;
    for (let i = 0; i < arr.length; i++) {
      if (i < period - 1) continue;
      if (!started) { out[i] = arr.slice(0, period).reduce((a, b) => a + b, 0) / period; started = true; continue; }
      out[i] = arr[i] * k + out[i - 1] * (1 - k);
    }
    return out;
  }

  function stddev(arr) {
    const mean = arr.reduce((a, b) => a + b, 0) / arr.length;
    return Math.sqrt(arr.map(x => (x - mean) ** 2).reduce((a, b) => a + b, 0) / arr.length);
  }

  // ── Indicators ───────────────────────────────────────────
  function calcRSI(arr, period = 14) {
    return arr.map((_, i) => {
      if (i < period) return null;
      let gains = 0, losses = 0;
      for (let j = i - period + 1; j <= i; j++) {
        const d = arr[j] - arr[j - 1];
        if (d > 0) gains += d; else losses += Math.abs(d);
      }
      const rs = (gains / period) / (losses / period || 1e-9);
      return 100 - 100 / (1 + rs);
    });
  }

  function calcMACD(arr) {
    const ema12 = ema(arr, 12);
    const ema26 = ema(arr, 26);
    const line   = arr.map((_, i) => ema12[i] != null && ema26[i] != null ? ema12[i] - ema26[i] : null);
    const signal = ema(line.map(v => v ?? 0), 9);
    const hist   = line.map((v, i) => v != null && signal[i] != null ? v - signal[i] : null);
    return { line, signal, hist };
  }

  function calcBollingerBands(arr, period = 20, mult = 2) {
    return sma(arr, period).map((mid, i) => {
      if (mid == null) return { upper: null, mid: null, lower: null, width: null, pct: null };
      const sd = stddev(arr.slice(i - period + 1, i + 1));
      const upper = mid + mult * sd, lower = mid - mult * sd;
      return { upper, mid, lower, width: upper - lower, pct: (arr[i] - lower) / (upper - lower) * 100 };
    });
  }

  function calcATR(h, l, c, period = 14) {
    const tr = h.map((_, i) =>
      i === 0 ? h[i] - l[i]
        : Math.max(h[i] - l[i], Math.abs(h[i] - c[i - 1]), Math.abs(l[i] - c[i - 1]))
    );
    return sma(tr, period).map((atrVal, i) => ({ tr: tr[i], atr: atrVal }));
  }

  function calcStochastic(h, l, c, period = 14) {
    return c.map((_, i) => {
      if (i < period - 1) return { k: null };
      const hh = Math.max(...h.slice(i - period + 1, i + 1));
      const ll = Math.min(...l.slice(i - period + 1, i + 1));
      return { k: hh === ll ? 50 : (c[i] - ll) / (hh - ll) * 100 };
    });
  }

  function calcVWAP(data) {
    let cumTP = 0, cumVol = 0;
    return data.map(d => {
      const tp = (d.high + d.low + d.close) / 3;
      cumTP += tp * d.volume; cumVol += d.volume;
      return cumVol ? cumTP / cumVol : null;
    });
  }

  function calcOBV(closes, volumes) {
    let o = 0;
    return closes.map((c, i) => {
      if (i === 0) { o = volumes[i]; return o; }
      o += c > closes[i - 1] ? volumes[i] : c < closes[i - 1] ? -volumes[i] : 0;
      return o;
    });
  }

  // ── Run all ───────────────────────────────────────────────
  const rsi14      = calcRSI(closes, 14);
  const macdResult = calcMACD(closes);
  const bb         = calcBollingerBands(closes, 20);
  const atrResult  = calcATR(highs, lows, closes, 14);
  const stoch      = calcStochastic(highs, lows, closes, 14);
  const vwap       = calcVWAP(data);
  const obv        = calcOBV(closes, volumes);
  const sma5       = sma(closes, 5);
  const sma10      = sma(closes, 10);
  const sma20      = sma(closes, 20);
  const ema9       = ema(closes, 9);
  const volSma5    = sma(volumes, 5);

  // ── Enrich each bar ──────────────────────────────────────
  const enhanced = data.map((d, i) => ({
    ...d,
    // Price action
    dailyChangePct : i === 0 ? 0 : (d.close - closes[i - 1]) / closes[i - 1] * 100,
    range          : d.high - d.low,
    rangePct       : (d.high - d.low) / d.close * 100,
    bodySize       : Math.abs(d.close - d.open),
    isBullish      : d.close >= d.open,
    // Moving averages
    sma5: sma5[i], sma10: sma10[i], sma20: sma20[i], ema9: ema9[i],
    // Momentum
    rsi            : rsi14[i],
    macdLine       : macdResult.line[i],
    macdSignal     : macdResult.signal[i],
    macdHist       : macdResult.hist[i],
    stochK         : stoch[i].k,
    // Volatility
    tr             : atrResult[i].tr,
    atr            : atrResult[i].atr,
    bbUpper        : bb[i].upper,
    bbMid          : bb[i].mid,
    bbLower        : bb[i].lower,
    bbWidth        : bb[i].width,
    bbPct          : bb[i].pct,   // 0 = lower band, 100 = upper band
    // Volume
    vwap           : vwap[i],
    obv            : obv[i],
    volSma5        : volSma5[i],
    relVolume      : volSma5[i] ? d.volume / volSma5[i] : null,
    // Structure
    support        : Math.min(...lows.slice(Math.max(0, i - 9), i + 1)),
    resistance     : Math.max(...highs.slice(Math.max(0, i - 9), i + 1)),
  }));

  const last = enhanced.at(-1);
  const prev = enhanced.at(-2);

  // ── Signal detection ─────────────────────────────────────
  const signals = [];
  if (last.rsi != null) {
    if (last.rsi < 30) signals.push({ name: 'RSI oversold',   type: 'BUY',  value: last.rsi });
    if (last.rsi > 70) signals.push({ name: 'RSI overbought', type: 'SELL', value: last.rsi });
  }
  if (last.macdLine != null && prev.macdLine != null) {
    if (last.macdLine > last.macdSignal && prev.macdLine <= prev.macdSignal)
      signals.push({ name: 'MACD bullish crossover', type: 'BUY',  value: last.macdLine });
    if (last.macdLine < last.macdSignal && prev.macdLine >= prev.macdSignal)
      signals.push({ name: 'MACD bearish crossover', type: 'SELL', value: last.macdLine });
  }
  if (last.bbPct != null) {
    if (last.bbPct < 10) signals.push({ name: 'Near BB lower band', type: 'BUY',  value: last.bbPct });
    if (last.bbPct > 90) signals.push({ name: 'Near BB upper band', type: 'SELL', value: last.bbPct });
  }
  if (last.close < last.vwap) signals.push({ name: 'Price below VWAP', type: 'SELL', value: last.vwap });
  if (last.relVolume > 1.5)   signals.push({ name: 'Volume spike',      type: 'NEUTRAL', value: last.relVolume });

  // ── ATR-based risk/reward levels ─────────────────────────
  const atr = last.atr ?? last.tr;
  const risk = {
    currentPrice : last.close,
    atr,
    atrPct       : atr / last.close * 100,
    stopLoss1x   : last.close - atr,
    stopLoss2x   : last.close - 2 * atr,
    target1x     : last.close + atr,
    target2x     : last.close + 2 * atr,
    target3x     : last.close + 3 * atr,
  };

  return {  summary: last };
}



// enhanced data
// const data = FormatHistoricalData(await getHistorical("AAPL", from, to, "1d"));
// console.log("enhanced data:", data);

async function GeminiAnalyze(rawData, enhancedData, wallet_Data, transaction_Data) {
  const prompt = `
You are an AI trading assistant.

Analyze the given stock data and decide the next action.

Return ONLY valid JSON in this format:
{
  "call": "BUY | SELL | HOLD",
  "confidence": 0-1,
  "reason": "short explanation"
}




Rules:
- Use indicators + recent price action
- Resolve conflicting signals
- Consider risk (ATR, volatility)
- Do NOT return anything except JSON

DATA:



Recent Raw Data (last 5 candles):
${JSON.stringify(rawData.slice(-5))}

Wallet Data:
${JSON.stringify(wallet_Data)}

Transaction History:
${JSON.stringify(transaction_Data)}
`;

  const response = await GeminiBot.models.generateContent({
    model: "gemini-2.5-flash", // stable model
    contents: prompt,
    generationConfig: {
      responseMimeType: "application/json" // 🔥 forces JSON output
    }
  });
  const final_res = response.candidates[0].content.parts[0].text
//   console.log("response:", response);
  console.log("actual response : " ,"type : (",typeof response.candidates[0].content.parts[0].text ,")",response.candidates[0].content.parts[0].text)
  return JSON.parse(final_res)
}

async function executeTrade(){   
    let { from, to } = getDateRange(30);
    const Historical_Data = await getHistorical(Sample_Transaction.stock, from, to, "1d");
  
    const enhanced_Data = FormatHistoricalData(Historical_Data.slice(-5));
    try {
        const res = await GeminiAnalyze(Historical_Data.slice(-5), Sample_Walleret, Sample_Transaction);
        console.log("Trade Decision:", res , typeof res);
    } catch (error) {
        console.error("Error executing trade:", error);
    }
}





async function listModels() {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1/models?key=${process.env.GEMINI_API_KEY}`
  );

  const data = await res.json();

  console.log(data.models.map(m => m.name));
}


let { from, to } = getDateRange(60);
const Historical_Data = await getHistorical(Sample_Transaction.stock, from, to, "1d");
console.log("Historical Data:", Historical_Data.slice());