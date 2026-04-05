import yahooFinance from 'yahoo-finance2';

async function run() {
    try {
        console.log("Fetching BTC-USD...");
        const quote = await yahooFinance.quote("BTC-USD");
        console.log("Quote:", quote.regularMarketPrice);
    } catch (e) {
        console.error("Error:", e.message);
    }
}
run();
