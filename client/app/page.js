"use client";
import React, { useEffect, useMemo, useState } from "react";
import axios from "axios";
import { Activity, Wallet, TrendingUp, Zap, Cpu, History } from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";
const INITIAL_CAPITAL = 1000;

function formatUsd(n) {
  return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function ChartTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <div
      style={{
        background: "rgba(12, 16, 24, 0.95)",
        border: "1px solid rgba(255,255,255,0.1)",
        borderRadius: 6,
        padding: "0.5rem 0.65rem",
        fontSize: "0.72rem",
        fontFamily: "var(--font-mono, ui-monospace, monospace)",
      }}
    >
      <div style={{ color: "#7d8590", marginBottom: 4 }}>{row.time}</div>
      <div style={{ color: "#e6edf3" }}>
        Equity <span style={{ color: "#3b82f6" }}>${formatUsd(row.equity)}</span>
      </div>
      <div style={{ color: row.pnl >= 0 ? "#22c55e" : "#ef4444", marginTop: 2 }}>
        P&amp;L {row.pnl >= 0 ? "+" : ""}${formatUsd(row.pnl)}
      </div>
    </div>
  );
}

export default function Dashboard() {
  const [wallet, setWallet] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [portfolioHistory, setPortfolioHistory] = useState([]);
  const [bots, setBots] = useState([]);
  const [tradeEvents, setTradeEvents] = useState([]);
  const [liveTotalValue, setLiveTotalValue] = useState(0);
  const [liveBtcPrice, setLiveBtcPrice] = useState(0);
  const [loadError, setLoadError] = useState(null);
  const [now, setNow] = useState(() => new Date());

  const [tradeStock] = useState("BTC-USD");
  const [isTrading, setIsTrading] = useState(false);

  const chartData = useMemo(() => {
    const rows = portfolioHistory || [];
    const mapped = rows.map((p, i) => {
      const ts = p.createdAt ? new Date(p.createdAt).getTime() : Number.MIN_SAFE_INTEGER + i;
      const equity = typeof p.totalValue === "number" ? p.totalValue : 0;
      return {
        sortKey: ts,
        time: p.createdAt
          ? new Date(p.createdAt).toLocaleString(undefined, {
              month: "short",
              day: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            })
          : `#${i + 1}`,
        equity,
        pnl: equity - INITIAL_CAPITAL,
      };
    });
    mapped.sort((a, b) => a.sortKey - b.sortKey);
    return mapped;
  }, [portfolioHistory]);

  const yDomain = useMemo(() => {
    if (!chartData.length) return ["auto", "auto"];
    const pnls = chartData.map((d) => d.pnl);
    let lo = Math.min(0, ...pnls);
    let hi = Math.max(0, ...pnls);
    if (lo === hi) {
      lo -= 25;
      hi += 25;
    }
    const pad = (hi - lo) * 0.12;
    return [lo - pad, hi + pad];
  }, [chartData]);

  const applyWalletPayload = (data) => {
    setWallet(data.wallet);
    setTransactions(data.transactions || []);
    setPortfolioHistory(data.portfolioHistory || []);
    setBots(data.bots || []);
    setTradeEvents(data.tradeEvents || []);
    setLiveTotalValue(data.liveTotalValue || 0);
    setLiveBtcPrice(data.liveBtcPrice || 0);
  };

  const fetchData = async () => {
    try {
      const res = await axios.get(`${API_BASE}/api/wallet`);
      if (res.data.success) {
        setLoadError(null);
        applyWalletPayload(res.data.data);
      }
    } catch (err) {
      console.error(err);
      setLoadError(err.message || "Could not reach the API");
    }
  };

  useEffect(() => {
    const tick = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(tick);
  }, []);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const res = await axios.get(`${API_BASE}/api/wallet`);
        if (cancelled || !res.data.success) return;
        setLoadError(null);
        applyWalletPayload(res.data.data);
      } catch (err) {
        if (!cancelled) {
          console.error(err);
          setLoadError(err.message || "Could not reach the API");
        }
      }
    };

    load();
    const interval = setInterval(load, 60000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  const handleTrade = async () => {
    if (!tradeStock) return;
    setIsTrading(true);
    try {
      const res = await axios.post(`${API_BASE}/api/trade`, { stock: tradeStock.toUpperCase() });
      if (res.data.success) await fetchData();
    } catch (err) {
      console.error(err);
    }
    setIsTrading(false);
  };

  if (!wallet) {
    return (
      <div className="terminal">
        <header className="terminal-header">
          <div className="terminal-brand">
            <div className="terminal-logo">TB</div>
            <div className="terminal-title">
              <strong>TradingBot</strong> — Console
            </div>
          </div>
        </header>
        <div className="shell-center">
          {loadError ? (
            <>
              <div className="err">{loadError}</div>
              <div className="sub">API expected at {API_BASE}</div>
            </>
          ) : (
            <div className="sub">Connecting to core…</div>
          )}
        </div>
      </div>
    );
  }

  const pnl = liveTotalValue - INITIAL_CAPITAL;
  const pnlPct = (pnl / INITIAL_CAPITAL) * 100;
  const pnlPositive = pnl >= 0;
  const lineColor = pnlPositive ? "#22c55e" : "#ef4444";

  return (
    <div className="terminal">
      <header className="terminal-header">
        <div className="terminal-brand">
          <div className="terminal-logo">TB</div>
          <div className="terminal-title">
            <strong>TradingBot</strong> — Paper desk
          </div>
        </div>
        <div className="terminal-meta">
          <span className="terminal-pill">
            <span className="terminal-live" aria-hidden />
            Feed live
          </span>
          <span className="tabular">{now.toLocaleTimeString(undefined, { hour12: false })}</span>
          <span className="tabular" style={{ color: "var(--text-muted)" }}>
            {tradeStock}
          </span>
        </div>
      </header>

      <div className="terminal-grid">
        <main className="terminal-main">
          <div className="stats-row">
            <div className="stat-card">
              <div className="stat-label">Net liquidation</div>
              <div className="stat-value tabular">${formatUsd(liveTotalValue)}</div>
              <div className="stat-sub">USD</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Session P&amp;L</div>
              <div className={`stat-value tabular ${pnlPositive ? "stat-value--up" : "stat-value--down"}`}>
                {pnlPositive ? "+" : ""}${formatUsd(pnl)}
              </div>
              <div className={`stat-sub ${pnlPositive ? "stat-value--up" : "stat-value--down"}`}>
                {pnlPositive ? "+" : ""}
                {pnlPct.toFixed(2)}%
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Cash</div>
              <div className="stat-value tabular">${formatUsd(wallet.amount)}</div>
              <div className="stat-sub">Buying power</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">BTC mark</div>
              <div className="stat-value tabular" style={{ color: "var(--accent)" }}>
                ${formatUsd(liveBtcPrice)}
              </div>
              <div className="stat-sub">Last</div>
            </div>
          </div>

          <div className="panel panel--chart">
            <div className="panel-head">
              <h2>
                <TrendingUp size={14} strokeWidth={2.25} />
                P&amp;L — mark-to-market
              </h2>
              <span className="panel-tag">Oldest → Newest</span>
            </div>
            {chartData.length === 0 ? (
              <div className="chart-empty">No equity snapshots yet — run a trade to populate history.</div>
            ) : (
              <div className="chart-wrap">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData} margin={{ top: 8, right: 12, left: 4, bottom: 4 }}>
                    <defs>
                      <linearGradient id="pnlFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={lineColor} stopOpacity={0.35} />
                        <stop offset="100%" stopColor={lineColor} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
                    <XAxis
                      dataKey="time"
                      tick={{ fill: "#7d8590", fontSize: 10 }}
                      tickLine={false}
                      axisLine={{ stroke: "rgba(255,255,255,0.08)" }}
                      interval="preserveStartEnd"
                      minTickGap={28}
                    />
                    <YAxis
                      tick={{ fill: "#7d8590", fontSize: 10 }}
                      tickLine={false}
                      axisLine={false}
                      domain={yDomain}
                      tickFormatter={(v) => `$${v >= 0 ? "" : "−"}${formatUsd(Math.abs(v))}`}
                      width={56}
                    />
                    <ReferenceLine y={0} stroke="rgba(255,255,255,0.2)" strokeDasharray="4 4" />
                    <Tooltip content={<ChartTooltip />} cursor={{ stroke: "rgba(59,130,246,0.4)" }} />
                    <Area
                      type="monotone"
                      dataKey="pnl"
                      name="P&L"
                      stroke={lineColor}
                      strokeWidth={2}
                      fill="url(#pnlFill)"
                      dot={false}
                      activeDot={{ r: 4, strokeWidth: 0, fill: lineColor }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          <div className="panel">
            <div className="panel-head">
              <h2>
                <Activity size={14} strokeWidth={2.25} />
                Watchlist
              </h2>
              <span className="panel-tag">BTC-USD</span>
            </div>
            <div className="quote-grid">
              <div className="quote-tile quote-tile--highlight">
                <div className="stat-label">Last price</div>
                <div className="stat-value tabular" style={{ fontSize: "1.35rem", color: "var(--accent)" }}>
                  ${formatUsd(liveBtcPrice)}
                </div>
              </div>
              <div className="quote-tile">
                <div className="stat-label">Position</div>
                {(() => {
                  const btcHolding = (wallet.holdings || []).find((h) => h.stock === "BTC-USD");
                  if (!btcHolding) {
                    return (
                      <>
                        <div className="stat-value tabular" style={{ fontSize: "1.1rem" }}>
                          0 BTC
                        </div>
                        <div className="stat-sub">Flat</div>
                      </>
                    );
                  }
                  return (
                    <>
                      <div className="stat-value tabular" style={{ fontSize: "1.1rem" }}>
                        {btcHolding.quantity.toFixed(6)} BTC
                      </div>
                      <div className="stat-sub">Avg {formatUsd(btcHolding.avgPrice || 0)}</div>
                    </>
                  );
                })()}
              </div>
            </div>
          </div>

          <div className="panel">
            <div className="panel-head">
              <h2>
                <History size={14} strokeWidth={2.25} />
                Decision log
              </h2>
            </div>
            <div className="event-stack">
              {tradeEvents.length > 0 ? (
                tradeEvents.map((event, i) => {
                  const finalCall = event.finalConsensus.call;
                  let domBot = "System";
                  let maxC = 0;
                  event.agentDecisions.forEach((a) => {
                    if (a.call === finalCall && a.confidence > maxC) {
                      maxC = a.confidence;
                      domBot = a.botName;
                    }
                  });

                  return (
                    <div key={i} className="event-card">
                      <div className="event-card-top">
                        <div>
                          <span style={{ fontSize: "0.65rem", color: "var(--text-muted)", letterSpacing: "0.06em" }}>
                            {new Date(event.createdAt).toLocaleString()}
                          </span>
                          <h3
                            style={{
                              color: "#fff",
                              marginTop: "0.35rem",
                              fontSize: "0.95rem",
                              display: "flex",
                              alignItems: "center",
                              gap: "0.5rem",
                              flexWrap: "wrap",
                            }}
                          >
                            Consensus
                            <span
                              className={`badge ${
                                event.finalConsensus.call === "BUY"
                                  ? "badge-buy"
                                  : event.finalConsensus.call === "SELL"
                                    ? "badge-sell"
                                    : "badge-hold"
                              }`}
                            >
                              {event.finalConsensus.call}
                            </span>
                          </h3>
                        </div>
                        <div style={{ textAlign: "right" }}>
                          <div className="tabular" style={{ color: "var(--accent)", fontWeight: 600, fontSize: "0.85rem" }}>
                            {event.stock} @ ${event.livePrice.toFixed(2)}
                          </div>
                          <div style={{ fontSize: "0.72rem", color: "var(--text-secondary)", marginTop: 4 }}>
                            Qty {event.finalConsensus.quantity.toFixed(4)}
                          </div>
                        </div>
                      </div>
                      <div className="event-card-body">
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            marginBottom: "0.5rem",
                            flexWrap: "wrap",
                            gap: "0.5rem",
                          }}
                        >
                          <span style={{ fontSize: "0.65rem", color: "var(--text-secondary)" }}>Synthesis</span>
                          <span style={{ fontSize: "0.65rem", color: "var(--text-secondary)" }}>
                            Lead model: <strong style={{ color: "#fff" }}>{domBot}</strong>
                          </span>
                        </div>
                        <div style={{ fontSize: "0.82rem", lineHeight: 1.5, color: "var(--text-primary)" }}>
                          {event.finalConsensus.reason}
                        </div>
                      </div>
                      <div className="event-agents">
                        <div style={{ fontSize: "0.65rem", color: "var(--text-muted)", letterSpacing: "0.05em" }}>
                          Agent votes
                        </div>
                        {event.agentDecisions.map((agent, j) => (
                          <div
                            key={j}
                            className={`agent-vote ${
                              agent.call === "BUY" ? "agent-vote--buy" : agent.call === "SELL" ? "agent-vote--sell" : ""
                            }`}
                          >
                            <div
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                marginBottom: "0.35rem",
                                flexWrap: "wrap",
                                gap: "0.35rem",
                              }}
                            >
                              <strong style={{ color: "#fff", fontSize: "0.8rem" }}>
                                {agent.botName}
                                {agent.botName === domBot ? " ★" : ""}
                              </strong>
                              <div className="tabular" style={{ display: "flex", gap: "0.65rem", fontSize: "0.72rem" }}>
                                <span
                                  className={`badge ${
                                    agent.call === "BUY"
                                      ? "badge-buy"
                                      : agent.call === "SELL"
                                        ? "badge-sell"
                                        : "badge-hold"
                                  }`}
                                >
                                  {agent.call}
                                </span>
                                <span style={{ color: "var(--text-secondary)" }}>
                                  {(agent.confidence || 0).toFixed(2)}
                                </span>
                              </div>
                            </div>
                            <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)", lineHeight: 1.45, fontStyle: "italic" }}>
                              {`"${agent.reason}"`}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })
              ) : (
                <div style={{ textAlign: "center", color: "var(--text-secondary)", padding: "1.5rem", fontSize: "0.85rem" }}>
                  No decisions recorded.
                </div>
              )}
            </div>
          </div>
        </main>

        <aside className="terminal-aside">
          <div className="panel panel--order">
            <div className="panel-head">
              <h2>
                <Zap size={14} strokeWidth={2.25} />
                Order ticket
              </h2>
            </div>
            <input type="text" className="input-symbol" value={tradeStock} disabled aria-label="Symbol" />
            <button type="button" className="btn-execute" onClick={handleTrade} disabled={isTrading}>
              {isTrading ? "Routing…" : `Run ${tradeStock}`}
            </button>
            <p className="hint">Risk: max 10% cash per buy (server rule)</p>
          </div>

          <div className="panel">
            <div className="panel-head">
              <h2>
                <Cpu size={14} strokeWidth={2.25} />
                Models
              </h2>
            </div>
            {bots.length > 0 ? (
              bots.map((b, i) => (
                <div key={i} className="agent-row">
                  <span style={{ color: "#fff", fontWeight: 500 }}>{b.name}</span>
                  <span
                    className="agent-eff tabular"
                    style={{
                      background:
                        b.efficiency > 1 ? "var(--up-dim)" : b.efficiency < 1 ? "var(--down-dim)" : "rgba(125,133,144,0.12)",
                      color: b.efficiency > 1 ? "var(--up)" : b.efficiency < 1 ? "var(--down)" : "var(--text-secondary)",
                    }}
                  >
                    {b.efficiency.toFixed(2)}
                  </span>
                </div>
              ))
            ) : (
              <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>No agents.</div>
            )}
          </div>

          <div className="panel">
            <div className="panel-head">
              <h2>
                <Wallet size={14} strokeWidth={2.25} />
                Fills
              </h2>
            </div>
            <div className="ledger">
              {transactions.length > 0 ? (
                transactions.map((tx, i) => (
                  <div key={i} className="ledger-row">
                    <div>
                      <div style={{ fontWeight: 600, color: "#fff" }}>{tx.stock}</div>
                      <div className="tabular" style={{ fontSize: "0.68rem", color: "var(--text-muted)", marginTop: 2 }}>
                        {new Date(tx.date).toLocaleString()}
                      </div>
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <span className={`badge ${tx.type === "BUY" ? "badge-buy" : "badge-sell"}`}>{tx.type}</span>
                      <div className="tabular" style={{ fontSize: "0.72rem", marginTop: 4, color: "var(--text-secondary)" }}>
                        {tx.quantity.toFixed(6)} @ ${tx.price.toFixed(2)}
                      </div>
                      <div
                        className="tabular"
                        style={{
                          fontSize: "0.68rem",
                          marginTop: 2,
                          color: tx.type === "BUY" ? "var(--down)" : "var(--up)",
                        }}
                      >
                        {tx.type === "BUY" ? "−" : "+"}${(tx.quantity * tx.price).toLocaleString(undefined, { maximumFractionDigits: 2 })}
                      </div>
                    </div>
                  </div>
                ))
              ) : (
                <div style={{ color: "var(--text-secondary)", textAlign: "center", padding: "1.25rem", fontSize: "0.8rem" }}>
                  No fills.
                </div>
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
