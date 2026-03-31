import { GoogleGenAI } from "@google/genai";
import Groq from "groq-sdk";
import dotenv from "dotenv";
dotenv.config();


const GeminiBot = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const GrokBot = new Groq({ apiKey: process.env.GROQ_API_KEY });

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

export { GeminiBot, GrokBot };