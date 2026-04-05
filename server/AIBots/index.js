import { GoogleGenAI } from "@google/genai";
import Groq from "groq-sdk";
import dotenv from "dotenv";
dotenv.config();

const OPENROUTER_BASE = "https://openrouter.ai/api/v1";

const GeminiBot = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const GrokBot = new Groq({ apiKey: process.env.GROQ_API_KEY });

/**
 * OpenRouter (OpenAI-compatible). Set OPENROUTER_API_KEY and optionally OPENROUTER_MODEL
 * (e.g. openai/gpt-4o-mini, anthropic/claude-3.5-sonnet).
 */
async function openRouterChatCompletions(body) {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error("OPENROUTER_API_KEY is not set");

  const headers = {
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
    "HTTP-Referer": process.env.OPENROUTER_HTTP_REFERER || "http://localhost:5000",
    "X-Title": process.env.OPENROUTER_APP_TITLE || "TradingBot",
  };

  const post = async (payload) => {
    const res = await fetch(`${OPENROUTER_BASE}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });
    const text = await res.text();
    return { res, text };
  };

  let { res, text } = await post(body);

  if (!res.ok && res.status === 404 && body.model && body.model !== "openrouter/free") {
    let noEndpoints = false;
    try {
      const j = JSON.parse(text);
      noEndpoints = String(j?.error?.message || "").includes("No endpoints found");
    } catch {
      noEndpoints = text.includes("No endpoints found");
    }
    if (noEndpoints) {
      console.warn(`OpenRouter: model "${body.model}" has no endpoints; retrying with openrouter/free`);
      ({ res, text } = await post({ ...body, model: "openrouter/free" }));
    }
  }

  if (!res.ok) {
    throw new Error(`OpenRouter ${res.status}: ${text.slice(0, 500)}`);
  }
  return JSON.parse(text);
}

// async function main() {
//   const response = await GeminiBot.models.generateContent({
//     model: "gemini-3-flash-preview",
//     contents: "Explain how AI works in a few words",
//   });
//   console.log(response.text);
// }
// await main();


//  async function getGroqChatCompletion() {
//   return GrokBot.chat.completions.create({
//     messages: [
//       {
//         role: "user",
//         content: "Explain the importance of fast language models",
//       },
//     ],
//     model: "openai/gpt-oss-20b",
//   });
// }

// await getGroqChatCompletion().then((response) => {
//   console.log(response.choices[0].message.content);
// }); 

export { GeminiBot, GrokBot, openRouterChatCompletions };