"use client";

// Heat Map – Visualize Your SF, interactive: the neighborhood map labeled and
// shaded by one of the site's six summary stats (Sold, Units sold, Volume, $/sf,
// DOM, Sold vs List), with the fog zones as an on/off layer. With fog on, the
// four zone boxes carry the same six stats as the By the Numbers boxes and act
// as filters. One sales category at a time. Closings by fog zone are in the
// report's Market Grids (Microclimate order). Data: app/lib/microclimate-market.json,
// built by reports/market/microclimate_market.py.

import { useMemo, useRef, useState } from "react";
import Link from "next/link";

const mShort = v => (v == null ? "—" : v >= 995_000 ? `$${(v / 1e6).toFixed(v >= 1e7 ? 0 : 1)}M` : `$${Math.round(v / 1e3)}K`);
const money = v => (v == null ? "—" : v >= 995_000 ? `$${(v / 1e6).toFixed(2)}M` : `$${Math.round(v / 1e3)}K`);
const usd = v => (v == null ? "—" : `$${Math.round(v).toLocaleString("en-US")}`);
const num = v => (v == null ? "—" : Math.round(v).toLocaleString("en-US"));
const pct = v => (v == null ? "—" : `${Math.round(v)}%`);
const vol = v => (v == null ? "—" : v >= 1e9 ? `$${(v / 1e9).toFixed(2)}B` : `$${Math.round(v / 1e6)}M`);
const volShort = v => (v == null ? "—" : v >= 1e9 ? `$${(v / 1e9).toFixed(1)}B` : `$${Math.round(v / 1e6)}M`);
// The change after a box row's label, as on the By the Numbers boxes.
const pctChg = (a, b) => (a == null || !b ? null : `${a / b - 1 >= 0 ? "+" : ""}${Math.round((a / b - 1) * 100)}%`);
const unit = (a, b, one, many) => (a == null || b == null ? null : `${a - b >= 0 ? "+" : ""}${Math.round(a - b)} ${Math.abs(Math.round(a) - Math.round(b)) === 1 ? one : many}`);
const chg = (a, b) => (a != null && b ? 100 * (a / b - 1) : null);
const sgn = v => (v == null ? "—" : `${v >= 0 ? "+" : ""}${Math.round(v)}%`);

// A neighborhood's figures for one category: [n, price, avg, ppsf, dom, pctList, volume], this year (a) and last (b).
const S = (h, cat) => h.s[cat] || { a: [0], b: [0] };
// The site's six summary stats, in the By the Numbers order.
const METRICS = [
  { k: "price", label: "Sold", val: a => a[1], lab: v => mShort(v) },
  { k: "n", label: "Units sold", val: a => (a[0] ? a[0] : null), lab: v => num(v) },
  { k: "vol", label: "Volume", val: a => (a[0] ? a[6] : null), lab: v => volShort(v) },
  { k: "ppsf", label: "$/sf", val: a => a[3], lab: v => usd(v) },
  { k: "dom", label: "DOM", val: a => a[4], lab: v => num(v) },
  { k: "pl", label: "Sold vs List", val: a => a[5], lab: v => pct(v) },
];
// A box's rows: this year, last year beside it, the change after the label.
const boxRows = (a, b) => [
  { label: "Sold", now: money(a[1]), then: money(b[1]), chg: pctChg(a[1], b[1]), big: true },
  { label: "Units sold", now: num(a[0]), then: num(b[0]), chg: pctChg(a[0], b[0]) },
  { label: "Volume", now: vol(a[6]), then: vol(b[6]), chg: pctChg(a[6], b[6]) },
  { label: "$/sf", now: usd(a[3]), then: usd(b[3]), chg: pctChg(a[3], b[3]) },
  { label: "DOM", now: num(a[4]), then: num(b[4]), chg: unit(a[4], b[4], "day", "days") },
  { label: "Sold vs List", now: pct(a[5]), then: pct(b[5]), chg: unit(a[5], b[5], "pt", "pts") },
];

const mix = (lo, hi, t) => lo.map((c, i) => Math.round(c + (hi[i] - c) * t));
const rgb = c => `rgb(${c.join(",")})`;
function scale(values) {
  const v = values.filter(x => x != null).sort((a, b) => a - b);
  return x => (x == null || v.length < 2 ? null : v.findIndex(y => y >= x) / (v.length - 1));
}

export default function MicroRealEstate({ data, guides }) {
  const [cat, setCat] = useState("all");
  const [metric, setMetric] = useState("price");
  const [fog, setFog] = useState(true);                             // fog-zone layer and zone boxes on/off
  const [on, setOn] = useState([true, true, true, true]);          // which fog zones are showing
  const [sel, setSel] = useState(null);                             // selected neighborhood name
  const [tip, setTip] = useState(null);                             // { name, x, y }
  const [view, setView] = useState({ z: 1, cx: data.map.w / 2, cy: data.map.h / 2 });
  const drag = useRef(null);
  const wrap = useRef(null);
  const M = METRICS.find(m => m.k === metric);
  const { w, h } = data.map;

  const rows = useMemo(() => data.hoods.map(hd => {
    const { a, b } = S(hd, cat);
    return { hd, a, b, v: M.val(a), name: hd.name, zone: hd.zone, temp: hd.temp, hours: hd.hours,
             n: a[0], price: a[1], ppsf: a[3], dom: a[4], pl: a[5], vs: a[0] >= 3 && b[0] >= 3 ? chg(a[1], b[1]) : null };
  }), [data, cat, M]);
  const byName = useMemo(() => Object.fromEntries(rows.map(r => [r.name, r])), [rows]);
  const visible = r => !fog || on[r.zone];
  const toRank = useMemo(() => scale(rows.filter(visible).map(r => r.v)), [rows, on, fog]);    // eslint-disable-line react-hooks/exhaustive-deps

  const fillFor = r => {
    if (fog) return "rgba(0,0,0,0)";
    const t = toRank(r.v);
    if (t == null) return "#EEF0F2";
    return rgb(mix([226, 233, 241], [32, 60, 95], t));
  };

  // zoom + pan
  const vw = w / view.z, vh = h / view.z;
  const vx = Math.min(Math.max(view.cx - vw / 2, 0), w - vw), vy = Math.min(Math.max(view.cy - vh / 2, 0), h - vh);
  const zoom = f => setView(v => ({ ...v, z: Math.min(6, Math.max(1, v.z * f)) }));
  const onDown = e => { drag.current = { x: e.clientX, y: e.clientY, cx: view.cx, cy: view.cy, moved: false }; };
  const onMove = e => {
    const d = drag.current;
    if (d && view.z > 1) {
      const r = e.currentTarget.getBoundingClientRect();
      const k = Math.max(vw / r.width, vh / r.height);              // the map keeps its shape inside the box
      const dx = (e.clientX - d.x) * k, dy = (e.clientY - d.y) * k;
      if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 4) d.moved = true;
      if (d.moved) { setView(v => ({ ...v, cx: d.cx - dx, cy: d.cy - dy })); setTip(null); return; }
    }
  };
  const onUp = () => { setTimeout(() => { drag.current = null; }, 0); };
  const hover = (e, name) => {
    if (drag.current?.moved) return;
    const r = wrap.current.getBoundingClientRect();
    setTip({ name, x: e.clientX - r.left, y: e.clientY - r.top, w: r.width });
  };
  const pick = name => { if (!drag.current?.moved) setSel(s => (s === name ? null : name)); };

  const lab = r => {                                              // label for a neighborhood on the map, if it fits
    if (!visible(r) || r.v == null) return null;
    const text = M.lab(r.v);
    const fs = Math.min(7.5, (r.hd.depth * 2.1) / (0.56 * text.length));
    return fs * view.z >= 3.4 ? { text, fs } : null;
  };

  const hov = tip && byName[tip.name];
  const cur = sel && byName[sel];

  const zoneCard = (z, i) => {
    const g = data.grid[cat][z.name];
    return (
      <button key={z.k} type="button" className={`mre-zone${on[i] ? "" : " off"}`} aria-pressed={on[i]}
        onClick={() => setOn(o => o.map((v, j) => (j === i ? !v : v)))} style={{ "--z": z.fill }}>
        <span className="mre-zk" style={{ background: z.fill, color: z.ink }}>{z.k}</span>
        <b>{z.name}</b>
        <small>{z.count} neighborhoods · {z.temp[0]}–{z.temp[1]}°F</small>
        {boxRows(g.y1, g.y0).map(row => (
          <span className={`lp-sbox-r${row.big ? " lp-sbox-big" : ""}`} key={row.label}>
            <span className="lp-sbox-l">{row.label}{row.chg ? <>: <b>{row.chg}</b></> : null}</span>
            <span className="lp-sbox-v">{row.now}<span className="lp-stat-prior">{row.then}</span></span>
          </span>
        ))}
      </button>
    );
  };

  return (
    <>
      <div className="mre-bar">
        <div className="mre-tabs" role="tablist" aria-label="Sales category">
          {data.cats.map(c => (
            <button key={c.key} role="tab" type="button" aria-selected={cat === c.key} className={cat === c.key ? "on" : ""} onClick={() => setCat(c.key)}>{c.short || c.label}</button>
          ))}
        </div>
        <label>Show <select value={metric} onChange={e => setMetric(e.target.value)}>{METRICS.map(m => <option key={m.k} value={m.k}>{m.label}</option>)}</select></label>
        <span className="mre-fog">Shade by
          <button type="button" role="switch" aria-checked={fog} className={fog ? "on" : ""}
            onClick={() => { setFog(f => !f); setOn([true, true, true, true]); }}>
            Fog zones <i aria-hidden="true" /><b>{fog ? "On" : "Off"}</b>
          </button>
        </span>
      </div>

      {fog ? <div className="mre-zones">{data.zones.map(zoneCard)}</div> : null}

      <div className={`mre-main${cur ? " sel" : ""}`}>
        <div className="mre-map" ref={wrap}>
          <svg viewBox={`${vx} ${vy} ${vw} ${vh}`} role="group" aria-label="Map of San Francisco's neighborhoods by fog zone"
            onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerLeave={() => { onUp(); setTip(null); }}
            style={{ cursor: view.z > 1 ? "grab" : "default", touchAction: view.z > 1 ? "none" : "auto" }}>
            <defs><clipPath id="mre-land"><path d={data.map.land} clipRule="evenodd" /></clipPath></defs>
            <rect width={w} height={h} fill="#EAF1F6" />
            <path d={data.map.land} fill={fog ? data.zones[0].fill : "#F3F4F5"} fillRule="evenodd" />
            {fog && (
              <g clipPath="url(#mre-land)">
                {data.map.contours.map((c, i) => <path key={i} d={c.d} fill={data.zones[c.z].fill} fillRule="evenodd" opacity={on[c.z] ? 1 : 0.2} />)}
              </g>
            )}
            <g>
              {rows.map(r => (
                <path key={r.name} d={r.hd.d} fill={fillFor(r)} fillOpacity={visible(r) ? 1 : 0.25} stroke="#fff" strokeWidth={0.6 / view.z ** 0.3} strokeLinejoin="round"
                  style={{ pointerEvents: visible(r) ? "all" : "none", cursor: "pointer" }}
                  onPointerEnter={e => visible(r) && hover(e, r.name)} onPointerMove={e => visible(r) && hover(e, r.name)} onClick={() => visible(r) && pick(r.name)} />
              ))}
              {sel && byName[sel] && <path d={byName[sel].hd.d} fill="none" stroke="#131A25" strokeWidth={2 / view.z ** 0.6} strokeLinejoin="round" style={{ pointerEvents: "none" }} />}
              {hov && hov.name !== sel && <path d={hov.hd.d} fill="none" stroke="#203C5F" strokeWidth={1.4 / view.z ** 0.6} strokeLinejoin="round" style={{ pointerEvents: "none" }} />}
            </g>
            <g style={{ pointerEvents: "none" }} fontFamily="Lato, Helvetica, Arial, sans-serif" fontWeight="700" textAnchor="middle">
              {rows.map(r => {
                const L = lab(r);
                return L ? <text key={r.name} x={r.hd.x} y={r.hd.y + L.fs * 0.36} fontSize={L.fs} fill="#131A25" stroke="#fff" strokeWidth={L.fs * 0.32} paintOrder="stroke" strokeLinejoin="round">{L.text}</text> : null;
              })}
            </g>
            <g transform={`translate(${vx + vw - 70 / view.z},${vy + vh - 22 / view.z}) scale(${1 / view.z})`} style={{ pointerEvents: "none" }}>
              <rect x="0" y="-3" width={data.map.mile} height="4" fill="#203C5F" /><text x={data.map.mile / 2} y="12" fontSize="8" fill="#203C5F" textAnchor="middle">1 mile</text>
            </g>
            <g transform={`translate(${vx + vw - 24 / view.z},${vy + 28 / view.z}) scale(${1 / view.z})`} style={{ pointerEvents: "none" }}>
              <path d="M0,-14 L6,4 L0,0 L-6,4Z" fill="#203C5F" /><text x="0" y="15" fontSize="9" fontWeight="700" fill="#203C5F" textAnchor="middle">N</text>
            </g>
          </svg>
          <div className="mre-zoom">
            <button type="button" onClick={() => zoom(1.5)} aria-label="Zoom in">+</button>
            <button type="button" onClick={() => zoom(1 / 1.5)} aria-label="Zoom out">−</button>
            <button type="button" onClick={() => setView({ z: 1, cx: w / 2, cy: h / 2 })} aria-label="Reset the map" className="r">Reset</button>
          </div>
          {tip && hov && (
            <div className="mre-tip" style={{ left: Math.min(tip.x + 14, tip.w - 200), top: tip.y + 14 }}>
              <b>{hov.name}</b>
              <span style={{ color: data.zones[hov.zone].ink === "#ffffff" ? "#fff" : "#131A25", background: data.zones[hov.zone].fill }} className="mre-tz">{data.zones[hov.zone].name}</span>
              <span>{hov.temp}°F est. · {hov.hours} fog hrs</span>
              <span>{hov.n ? <>{money(hov.price)} · {usd(hov.ppsf)}/sf · {hov.n} sold</> : "No sales yet this year"}</span>
            </div>
          )}
          {!fog && <div className="mre-key"><span>Lower</span><i /><span>Higher {M.label.toLowerCase()}</span></div>}
        </div>

        {cur ? (
          <aside className="mre-side" aria-live="polite">
            <div className="mre-sh">
              <div><b>{cur.name}</b><span className="mre-tz" style={{ background: data.zones[cur.zone].fill, color: data.zones[cur.zone].ink }}>{data.zones[cur.zone].name}</span></div>
              <button type="button" className="mre-x" onClick={() => setSel(null)} aria-label="Clear the selection">×</button>
            </div>
            <p className="mre-sm">{cur.temp}°F typical summer afternoon · {cur.hours} fog hours a day</p>
            <span className="mre-mix" aria-hidden="true">{data.zones.map(z => <i key={z.name} style={{ width: `${100 * (cur.hd.mix[z.name] || 0)}%`, background: z.fill }} />)}</span>
            <table className="mre-st">
              <thead><tr><th className="l">{data.year} (last year lighter)</th><th># Sold</th><th>Median price</th><th>vs {data.year - 1}</th><th>$/sf</th><th>DOM</th></tr></thead>
              <tbody>{data.cats.map(c => {
                const { a, b } = S(cur.hd, c.key);
                return (
                  <tr key={c.key} className={c.key === cat ? "cur" : ""}>
                    <td className="l"><button type="button" onClick={() => setCat(c.key)}>{c.short || c.label}</button></td>
                    <td>{num(a[0])}<i>{num(b[0])}</i></td><td>{money(a[1])}<i>{money(b[1])}</i></td>
                    <td>{a[0] >= 3 && b[0] >= 3 ? sgn(chg(a[1], b[1])) : "—"}</td><td>{usd(a[3])}<i>{usd(b[3])}</i></td><td>{num(a[4])}<i>{num(b[4])}</i></td>
                  </tr>
                );
              })}</tbody>
            </table>
            <div className="mre-links">
              <Link href={`/fog?${new URLSearchParams({ hood: cur.name, details: "all" })}`}>Sold homes on the map →</Link>
              {guides[cur.name] ? <Link href={`/neighborhoods/${guides[cur.name]}`}>Neighborhood guide →</Link> : null}
            </div>
          </aside>
        ) : null}
      </div>

    </>
  );
}
