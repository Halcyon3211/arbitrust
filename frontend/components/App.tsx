"use client";
// Arbiter — standalone arbitrated-escrow dApp. Dark trust/legal style (slate + amber). Self-contained.
import { useEffect, useMemo, useState } from "react";
import { useAccount, useConnect, useDisconnect, useChainId, useReadContract, useWriteContract, useWaitForTransactionReceipt } from "wagmi";
import { parseEther, formatEther, parseUnits, formatUnits } from "viem";

const K = (process.env.NEXT_PUBLIC_CONTRACT_ADDRESS || "0x0") as `0x${string}`;
const EURC = (process.env.NEXT_PUBLIC_EURC_ADDRESS || "0x89B50855Aa3bE2F677cD6303Cec089B5F319D72a") as `0x${string}`;
const ED = Number(process.env.NEXT_PUBLIC_EURC_DECIMALS || "6");
const CHAIN = 5042002, HEX = "0x4CEF52";
const ABI = [
  { name: "create", type: "function", stateMutability: "payable", inputs: [{ name: "seller", type: "address" }, { name: "arbiter", type: "address" }, { name: "desc", type: "string" }], outputs: [{ type: "uint256" }] },
  { name: "release", type: "function", stateMutability: "nonpayable", inputs: [{ name: "id", type: "uint256" }], outputs: [] },
  { name: "refund", type: "function", stateMutability: "nonpayable", inputs: [{ name: "id", type: "uint256" }], outputs: [] },
  { name: "get", type: "function", stateMutability: "view", inputs: [{ name: "id", type: "uint256" }], outputs: [{ type: "tuple", components: [{ name: "buyer", type: "address" }, { name: "seller", type: "address" }, { name: "arbiter", type: "address" }, { name: "desc", type: "string" }, { name: "amount", type: "uint256" }, { name: "status", type: "uint8" }] }] },
  { name: "total", type: "function", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { name: "quote", type: "function", stateMutability: "view", inputs: [{ name: "u", type: "bool" }, { name: "a", type: "uint256" }], outputs: [{ type: "uint256" }] },
  { name: "swapUsdcToEurc", type: "function", stateMutability: "payable", inputs: [{ name: "minOut", type: "uint256" }], outputs: [{ type: "uint256" }] },
  { name: "earnApyBps", type: "function", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { name: "earnDeposit", type: "function", stateMutability: "payable", inputs: [], outputs: [] },
  { name: "earnWithdraw", type: "function", stateMutability: "nonpayable", inputs: [], outputs: [] },
  { name: "earnPrincipal", type: "function", stateMutability: "view", inputs: [{ name: "u", type: "address" }], outputs: [{ type: "uint256" }] },
] as const;
const m = (w?: bigint, d = 2) => w === undefined ? "0.00" : Number(formatEther(w)).toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });
const cut = (a?: string) => a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "";
const isAddr = (s: string) => /^0x[a-fA-F0-9]{40}$/.test(s);
const ST = ["In escrow", "Released", "Refunded"];
async function toArc() { const e = (window as any).ethereum; if (!e) return; try { await e.request({ method: "wallet_addEthereumChain", params: [{ chainId: HEX, chainName: "Arc Testnet", nativeCurrency: { name: "USDC", symbol: "USDC", decimals: 18 }, rpcUrls: ["https://rpc.testnet.arc.network"], blockExplorerUrls: ["https://testnet.arcscan.app"] }] }); } catch { try { await e.request({ method: "wallet_switchEthereumChain", params: [{ chainId: HEX }] }); } catch {} } }

export default function App() {
  const { address, isConnected } = useAccount();
  const net = useChainId();
  const { connectors, connect } = useConnect();
  const { disconnect } = useDisconnect();
  const [pop, setPop] = useState(false);
  const [view, setView] = useState<"deals" | "earn" | "swap">("deals");
  const [f, setF] = useState({ seller: "", arb: "", desc: "", amt: "" });
  const [dep, setDep] = useState("");
  const [sw, setSw] = useState("");
  const w = useWriteContract();
  const rc = useWaitForTransactionReceipt({ hash: w.data, query: { enabled: !!w.data } });
  const busy = w.isPending || rc.isLoading;
  useEffect(() => { if (rc.isSuccess) { w.reset(); setF({ seller: "", arb: "", desc: "", amt: "" }); setDep(""); setSw(""); } }, [rc.isSuccess]); // eslint-disable-line
  const total = useReadContract({ address: K, abi: ABI, functionName: "total" });
  const apy = useReadContract({ address: K, abi: ABI, functionName: "earnApyBps" });
  const prin = useReadContract({ address: K, abi: ABI, functionName: "earnPrincipal", args: address ? [address] : undefined, query: { enabled: !!address } });
  const swWei = useMemo(() => { try { return parseEther(sw || "0"); } catch { return 0n; } }, [sw]);
  const out = useReadContract({ address: K, abi: ABI, functionName: "quote", args: [true, swWei], query: { enabled: swWei > 0n } });
  const n = total.data !== undefined ? Number(total.data) : 0;
  const wrong = isConnected && net !== CHAIN;
  const apyPct = apy.data === undefined ? "—" : (Number(apy.data) / 100).toFixed(1);
  const call = (fn: string, a: any[], v?: bigint) => w.writeContract({ address: K, abi: ABI, functionName: fn as any, args: a, value: v });

  return (
    <div style={{ minHeight: "100vh", background: "#10131a", color: "#e2e6ee", fontFamily: '"Spline Sans","Segoe UI",sans-serif' }}>
      <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "16px 6vw", borderBottom: "1px solid #20242f" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}><span style={{ width: 32, height: 32, borderRadius: 8, background: "#13161e", border: "1px solid #f59e0b55", display: "grid", placeItems: "center", fontSize: 17 }}>⚖️</span><b style={{ fontSize: 18, letterSpacing: ".02em" }}>Arbiter</b></div>
        <div style={{ display: "flex", gap: 18, alignItems: "center" }}>
          <div style={{ display: "flex", gap: 4 }}>{(["deals", "earn", "swap"] as const).map(k => <button key={k} onClick={() => setView(k)} style={{ background: "none", border: 0, color: view === k ? "#f59e0b" : "#7a8194", fontWeight: 600, fontSize: 13.5, padding: "6px 10px", cursor: "pointer" }}>{k === "deals" ? "Escrows" : k === "earn" ? "Yield" : "Swap"}</button>)}</div>
          {wrong && <button onClick={toArc} style={{ background: "#dc2626", color: "#fff", border: 0, padding: "8px 13px", borderRadius: 8, fontWeight: 600, fontSize: 12.5, cursor: "pointer" }}>Switch to Arc</button>}
          <div style={{ position: "relative" }}>
            <button onClick={() => setPop(p => !p)} style={{ background: "#f59e0b", color: "#1a1206", border: 0, padding: "9px 16px", borderRadius: 8, fontWeight: 700, fontSize: 13, cursor: "pointer" }}>{isConnected ? cut(address) : "Connect"}</button>
            {pop && <div style={{ position: "absolute", right: 0, top: "115%", background: "#161922", border: "1px solid #2a2f3c", borderRadius: 10, padding: 6, minWidth: 190, zIndex: 20 }}>
              {isConnected ? <button onClick={() => { disconnect(); setPop(false); }} style={di("#f87171")}>Disconnect</button> : connectors.map(c => <button key={c.uid} onClick={() => { connect({ connector: c }); setPop(false); }} style={di("#e2e6ee")}>{c.name}</button>)}
            </div>}
          </div>
        </div>
      </header>

      <section style={{ maxWidth: 720, margin: "0 auto", padding: "44px 24px 22px", textAlign: "center" }}>
        <div style={{ color: "#f59e0b", fontWeight: 600, letterSpacing: ".22em", textTransform: "uppercase", fontSize: 11.5 }}>Trustless escrow with a neutral arbiter</div>
        <h1 style={{ fontSize: 42, fontWeight: 700, margin: "14px 0 0", letterSpacing: "-.02em" }}>Deal safely. Settle fairly.</h1>
        <p style={{ color: "#7a8194", marginTop: 12, fontSize: 16 }}>Funds locked in USDC until released — or refunded by the arbiter if a dispute arises.</p>
      </section>

      <main style={{ maxWidth: 640, margin: "0 auto", padding: "4px 24px 70px" }}>
        {view === "deals" && <div style={{ display: "grid", gap: 14 }}>
          <div style={panel}>
            <div style={ttl}>Open an escrow</div>
            <In v={f.seller} on={x => setF(s => ({ ...s, seller: x }))} ph="Seller 0x…" />
            <In v={f.arb} on={x => setF(s => ({ ...s, arb: x }))} ph="Arbiter 0x…" />
            <In v={f.desc} on={x => setF(s => ({ ...s, desc: x }))} ph="What's the deal?" />
            <In v={f.amt} on={x => setF(s => ({ ...s, amt: x }))} ph="Amount USDC" t="number" />
            <button disabled={!isConnected || busy || !isAddr(f.seller) || !isAddr(f.arb) || !(Number(f.amt) > 0)} onClick={() => call("create", [f.seller as `0x${string}`, f.arb as `0x${string}`, f.desc], parseEther(f.amt || "0"))} style={cta(busy)}>{busy ? "Confirming…" : "Lock funds ⚖️"}</button>
          </div>
          {n === 0 && <div style={{ ...panel, textAlign: "center", color: "#5b6275" }}>No escrows yet</div>}
          {Array.from({ length: n }, (_, i) => BigInt(n - 1 - i)).map(id => <Deal key={id.toString()} id={id} busy={busy} onRelease={() => call("release", [id])} onRefund={() => call("refund", [id])} />)}
        </div>}

        {view === "earn" && <div style={panel}>
          <div style={ttl}>Idle-funds yield · {apyPct}% APY</div>
          <div style={{ color: "#7a8194", fontSize: 14, marginBottom: 12 }}>Principal <b style={{ color: "#f59e0b" }}>${m(prin.data as bigint)}</b></div>
          <In v={dep} on={setDep} ph="USDC to deposit" t="number" />
          <div style={{ display: "flex", gap: 10 }}>
            <button disabled={!isConnected || busy || !(Number(dep) > 0)} onClick={() => call("earnDeposit", [], parseEther(dep || "0"))} style={cta(busy)}>{busy ? "…" : "Deposit"}</button>
            <button disabled={busy || !(prin.data && (prin.data as bigint) > 0n)} onClick={() => call("earnWithdraw", [])} style={{ ...cta(busy), background: "transparent", color: "#f59e0b", border: "1px solid #f59e0b" }}>Withdraw</button>
          </div>
        </div>}

        {view === "swap" && <div style={panel}>
          <div style={ttl}>Swap USDC -&gt; EURC</div>
          <In v={sw} on={setSw} ph="USDC amount" t="number" />
          <div style={{ color: "#7a8194", fontSize: 14, margin: "2px 0 12px" }}>Receive ≈ <b style={{ color: "#f59e0b" }}>{out.data !== undefined ? Number(formatUnits(out.data as bigint, ED)).toLocaleString(undefined, { maximumFractionDigits: 4 }) : "0"} EURC</b></div>
          <button disabled={!isConnected || busy || !(swWei > 0n)} onClick={() => call("swapUsdcToEurc", [0n], swWei)} style={cta(busy)}>{busy ? "…" : "Swap"}</button>
        </div>}
      </main>
      <footer style={{ borderTop: "1px solid #20242f", padding: "20px 6vw", color: "#5b6275", fontSize: 13, textAlign: "center" }}>Built on <a href="https://arc.network" target="_blank" rel="noopener noreferrer" style={{ color: "#f59e0b", textDecoration: "none" }}>Arc Network</a></footer>
    </div>
  );
}
function Deal({ id, busy, onRelease, onRefund }: { id: bigint; busy: boolean; onRelease: () => void; onRefund: () => void }) {
  const g = useReadContract({ address: K, abi: ABI, functionName: "get", args: [id] });
  if (!g.data) return null; const it = g.data as any; const st = Number(it.status);
  return (
    <div style={panel}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start" }}>
        <div><div style={{ fontWeight: 600, fontSize: 15.5 }}>{it.desc || `Escrow #${id}`}</div><div style={{ color: "#5b6275", fontSize: 12.5, marginTop: 3 }}>buyer {cut(it.buyer)} · seller {cut(it.seller)}</div><div style={{ color: "#5b6275", fontSize: 12.5 }}>arbiter {cut(it.arbiter)}</div></div>
        <div style={{ textAlign: "right" }}><div style={{ fontWeight: 700, color: "#f59e0b" }}>${m(it.amount)}</div><span style={{ fontSize: 12, color: st === 1 ? "#4ade80" : st === 2 ? "#f87171" : "#fbbf24" }}>{ST[st] || "—"}</span></div>
      </div>
      {st === 0 && <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
        <button disabled={busy} onClick={onRelease} style={{ ...cta(busy), marginTop: 0 }}>{busy ? "…" : "Release to seller"}</button>
        <button disabled={busy} onClick={onRefund} style={{ ...cta(busy), marginTop: 0, background: "#1c1f29", color: "#e2e6ee", width: "auto", padding: "0 20px" }}>Refund</button>
      </div>}
    </div>
  );
}
const panel: React.CSSProperties = { background: "#161922", border: "1px solid #242937", borderRadius: 14, padding: "18px 20px" };
const ttl: React.CSSProperties = { fontWeight: 700, fontSize: 16, marginBottom: 12 };
const cta = (d?: boolean): React.CSSProperties => ({ width: "100%", marginTop: 4, background: "#f59e0b", color: "#1a1206", border: 0, borderRadius: 10, padding: "12px 0", fontSize: 14.5, fontWeight: 700, cursor: d ? "not-allowed" : "pointer", opacity: d ? .55 : 1 });
const In = ({ v, on, ph, t }: { v: string; on: (x: string) => void; ph: string; t?: string }) => <input value={v} onChange={e => on(e.target.value)} placeholder={ph} type={t || "text"} style={{ width: "100%", boxSizing: "border-box", background: "#10131a", border: "1px solid #2a2f3c", borderRadius: 10, padding: "12px 14px", color: "#e2e6ee", fontSize: 14.5, outline: "none", marginBottom: 10 }} />;
const di = (color: string): React.CSSProperties => ({ display: "block", width: "100%", textAlign: "left", background: "none", border: 0, padding: "9px 12px", borderRadius: 8, color, fontWeight: 600, fontSize: 13.5, cursor: "pointer" });
