// PDF edition of the Idea Evaluation deck: same content, order and colours as the PowerPoint,
// laid out as 16:9 landscape pages. Slides with nothing real to say are left out. Long lists
// flow onto a continuation page instead of being cut off.
import PDFDocument from "pdfkit";
import fs from "fs";
import path from "path";
import { VERDICT_LABELS, computeProjection, totalSavings, stripCitations } from "./ideaEvaluation";
import { extractRoadmapSteps } from "./businessCaseRoadmap";
import { clip, bullets, type IdeaDeckInput } from "./ideaDeck";

const C = {
  navy: "#1E2761", navyDeep: "#151C4A", blue: "#3B5BA5", amber: "#F2A33A", ice: "#CADCFC",
  panel: "#EEF2FB", ink: "#1F2937", slate: "#475569", muted: "#8A94A6", white: "#FFFFFF",
  green: "#E7F5EC", greenInk: "#1E7B45", red: "#FDECEC", redInk: "#B3261E", sand: "#FFF4E0", sandInk: "#A15C00", blueTint: "#E6EEFB",
};
const W = 960, H = 540, M = 44;
const HEAD = "Times-Bold", BODY = "Helvetica", BOLD = "Helvetica-Bold", ITAL = "Helvetica-Oblique";

const money = (n: number) => `${n < 0 ? "-" : ""}$${Math.round(Math.abs(n)).toLocaleString("en-US")}`;
const has = (s: string | null | undefined): s is string => !!s && s.trim().length > 0;
// The built-in PDF fonts only cover Latin-1/WinAnsi: swap the few common characters outside it.
const t = (s: string | null | undefined) =>
  stripCitations(s ?? "")
    .replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2026/g, "...").replace(/\u2192/g, "->").replace(/\u2022/g, "-").replace(/[^\x09\x0A\x20-\x7E\u00A0-\u00FF]/g, "")
    .replace(/\s+\n/g, "\n").trim();

function logoBuf(): Buffer | null {
  try { return fs.readFileSync(path.join(process.cwd(), "public", "executa-mark.png")); } catch { return null; }
}

export async function generateIdeaDeckPdf(i: IdeaDeckInput): Promise<Buffer> {
  const doc = new PDFDocument({ size: [W, H], margin: 0, autoFirstPage: false, info: { Title: `${i.name} - Idea evaluation`, Author: "Executa" } });
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((res) => doc.on("end", () => res(Buffer.concat(chunks))));

  let pageNo = 0;
  let curTitle = "", curSub: string | undefined, curSection = "", curDark = false;
  let y = 0;

  const footer = () => {
    doc.font(BODY).fontSize(8).fillColor(curDark ? C.ice : C.muted);
    doc.text(`${t(i.name)}  -  Confidential  |  ${curSection}`, M, H - 26, { width: 700, lineBreak: false });
    doc.text(String(pageNo), W - M - 40, H - 26, { width: 40, align: "right", lineBreak: false });
  };
  function page(title: string, sub: string | undefined, section: string, dark = false, cont = false) {
    doc.addPage({ size: [W, H], margin: 0 });
    pageNo += 1;
    curTitle = title; curSub = sub; curSection = section; curDark = dark;
    doc.rect(0, 0, W, H).fill(dark ? C.navy : C.white);
    doc.font(HEAD).fontSize(26).fillColor(dark ? C.white : C.ink).text(t(cont ? `${title} (continued)` : title), M, 30, { width: W - 2 * M, lineBreak: false });
    y = 66;
    if (sub && !cont) {
      doc.font(BODY).fontSize(12).fillColor(dark ? C.ice : C.slate).text(t(sub), M, y, { width: W - 2 * M, height: 30 });
      y = 96;
    } else if (cont) y = 76;
    y += 10;
    footer();
  }
  const bottom = H - 44;
  function ensure(h: number) {
    if (y + h > bottom) page(curTitle, curSub, curSection, curDark, true);
  }
  const card = (x: number, yy: number, w: number, h: number, fill: string) => doc.roundedRect(x, yy, w, h, 6).fill(fill);
  // Measured paragraph; returns height used.
  function para(text: string, x: number, yy: number, w: number, opts: { font?: string; size?: number; color?: string; gap?: number } = {}) {
    const font = opts.font ?? BODY, size = opts.size ?? 13;
    doc.font(font).fontSize(size).fillColor(opts.color ?? C.ink);
    const h = doc.heightOfString(text, { width: w });
    doc.text(text, x, yy, { width: w });
    return h + (opts.gap ?? 0);
  }
  function heading(text: string, color = C.navy) {
    ensure(30);
    doc.font(HEAD).fontSize(16).fillColor(color).text(t(text), M, y, { width: W - 2 * M, lineBreak: false });
    y += 25;
  }
  function body(text: string, opts: { font?: string; size?: number; color?: string; x?: number; w?: number } = {}) {
    const x = opts.x ?? M, w = opts.w ?? W - 2 * M;
    const s = t(text);
    if (!s) return;
    doc.font(opts.font ?? BODY).fontSize(opts.size ?? 13);
    ensure(doc.heightOfString(s, { width: w }) + 4);
    y += para(s, x, y, w, { font: opts.font, size: opts.size, color: opts.color ?? C.ink, gap: 6 });
  }
  function list(items: string[], opts: { x?: number; w?: number; size?: number; color?: string } = {}) {
    for (const it of items) {
      const s = t(it).replace(/^[-*]\s+/, "");
      if (!s) continue;
      const x = opts.x ?? M, w = (opts.w ?? W - 2 * M) - 14;
      doc.font(BODY).fontSize(opts.size ?? 13);
      ensure(doc.heightOfString(s, { width: w }) + 4);
      doc.fillColor(C.amber).circle(x + 3, y + 6, 2).fill();
      y += para(s, x + 14, y, w, { size: opts.size, color: opts.color ?? C.ink, gap: 4 });
    }
  }
  function table(head: string[], rows: string[][], colW: number[], opts: { boldLast?: boolean } = {}) {
    const x0 = M;
    const numeric = colW.map((_, k) => rows.length > 0 && rows.every((r) => /^[-$]?[\d][\d,.%$\-/ ]*[KMB]?$/.test(t(r[k] ?? "")) ));
    const rowH = (cells: string[], size: number) => Math.max(20, ...cells.map((c, k) => { doc.font(BODY).fontSize(size); return doc.heightOfString(t(c), { width: colW[k] - 12 }) + 10; }));
    const drawRow = (cells: string[], fill: string | null, color: string, bold: boolean) => {
      const h = rowH(cells, 11);
      ensure(h);
      if (fill) doc.rect(x0, y, colW.reduce((a, b) => a + b, 0), h).fill(fill);
      let cx = x0;
      cells.forEach((c, k) => {
        doc.font(bold ? BOLD : BODY).fontSize(11).fillColor(color).text(t(c), cx + 6, y + 5, { width: colW[k] - 12, align: numeric[k] && k > 0 ? "right" : "left" });
        cx += colW[k];
      });
      doc.moveTo(x0, y + h).lineTo(x0 + colW.reduce((a, b) => a + b, 0), y + h).lineWidth(0.5).strokeColor("#DDE3F0").stroke();
      y += h;
    };
    drawRow(head, C.navy, C.white, true);
    rows.forEach((r, idx) => drawRow(r, null, C.slate, !!opts.boldLast && idx === rows.length - 1));
    y += 8;
  }

  const research = i.research && has(i.research.summary) ? i.research : null;
  const cost = i.cost && i.cost.firstYearTotal > 0 ? i.cost : null;
  const funding = i.ask.funding && i.ask.funding > 0 ? i.ask.funding : null;

  // Title ----------------------------------------------------------------------------------
  doc.addPage({ size: [W, H], margin: 0 });
  pageNo += 1;
  doc.rect(0, 0, W, H).fill(C.navy);
  doc.circle(820, 470, 190).fill(C.navyDeep);
  doc.circle(900, 520, 90).fill(C.ice);
  const logo = logoBuf();
  if (logo) { try { doc.image(logo, M, 40, { width: 34, height: 34 }); } catch { /* ignore */ } }
  doc.font(BOLD).fontSize(13).fillColor(C.white).text("EXECUTA", logo ? M + 46 : M, 50, { characterSpacing: 2, lineBreak: false });
  doc.font(HEAD).fontSize(36).fillColor(C.white).text(t(i.name), M, 150, { width: 680, height: 130 });
  const tag = t(clip(i.problem ?? i.solution, 220));
  if (tag) doc.font(ITAL).fontSize(15).fillColor(C.ice).text(tag, M, 300, { width: 620, height: 80 });
  doc.font(BODY).fontSize(10).fillColor(C.ice).text(`Idea evaluation  |  Prepared ${i.generatedAt.toLocaleDateString("en-US", { month: "long", year: "numeric" })}`, M, H - 50, { lineBreak: false });

  // Executive summary -------------------------------------------------------------------------
  {
    page("Executive summary", clip(i.executiveSummary ?? i.solution, 160) || undefined, "Executive summary");
    const stats: [string, string][] = [];
    if (i.feasibilityScore != null) stats.push([`${i.feasibilityScore}/100`, "Feasibility score"]);
    if (cost) stats.push([money(cost.firstYearTotal), "Estimated first-year cost"]);
    if (funding) stats.push([money(funding), "Funding requested"]);
    if (research && research.competitors.length) stats.push([String(research.competitors.length), "Competitors analysed"]);
    const shown = stats.slice(0, 4);
    if (shown.length) {
      const w = (W - 2 * M - (shown.length - 1) * 14) / shown.length;
      shown.forEach(([b, l], k) => {
        const x = M + k * (w + 14);
        card(x, y, w, 70, C.blueTint);
        doc.font(HEAD).fontSize(24).fillColor(C.navy).text(b, x + 12, y + 10, { width: w - 24, lineBreak: false });
        doc.font(BODY).fontSize(10).fillColor(C.slate).text(l, x + 12, y + 46, { width: w - 24, lineBreak: false });
      });
      y += 86;
    }
    const rows: [string, string | null][] = [
      ["Problem", has(i.problem) ? clip(i.problem, 260) : null],
      ["Solution", has(i.solution) ? clip(i.solution, 260) : null],
      ["Market", research ? clip(research.positioning || research.summary, 260) : null],
      ["Recommendation", i.recommendation ? clip(`${VERDICT_LABELS[i.recommendation.verdict]}. ${i.recommendation.headline}`, 260) : null],
      ["The ask", has(i.ask.decision) ? clip(i.ask.decision, 260) : null],
    ];
    for (const [k, v] of rows) {
      if (!v) continue;
      heading(k);
      body(v, { color: C.slate });
    }
  }

  // Recommendation ---------------------------------------------------------------------------
  if (i.recommendation) {
    const r = i.recommendation;
    page("Recommendation", "Whether to take this forward, and why", "Recommendation");
    const bg = r.verdict === "PROCEED" ? C.greenInk : r.verdict === "DO_NOT_PROCEED" ? C.redInk : C.amber;
    const ink = r.verdict === "PROCEED" || r.verdict === "DO_NOT_PROCEED" ? C.white : C.navy;
    card(M, y, W - 2 * M, 66, bg);
    doc.font(HEAD).fontSize(20).fillColor(ink).text(VERDICT_LABELS[r.verdict], M + 16, y + 8, { width: W - 2 * M - 32, lineBreak: false });
    if (r.headline) doc.font(BODY).fontSize(11.5).fillColor(ink).text(t(clip(r.headline, 190)), M + 16, y + 36, { width: W - 2 * M - 32, height: 28 });
    y += 80;
    const colW = (W - 2 * M - 16) / 2;
    const lists: [string, string[], string, string][] = [["Why take it forward", r.whyYes.slice(0, 4), C.green, C.greenInk], ["Why not / concerns", r.whyNot.slice(0, 4), C.red, C.redInk]];
    const top = y;
    let maxH = 0;
    lists.forEach(([title, items, fill, color], k) => {
      const x = M + k * (colW + 16);
      const hs = items.map((it) => { doc.font(BODY).fontSize(10.5); return doc.heightOfString(t(clip(it, 150)), { width: colW - 44 }) + 5; });
      const h = 34 + hs.reduce((a, b) => a + b, 0) + 8;
      maxH = Math.max(maxH, h);
      card(x, top, colW, Math.max(h, 150), fill);
      doc.font(HEAD).fontSize(13).fillColor(color).text(title, x + 16, top + 10, { width: colW - 32, lineBreak: false });
      let yy = top + 34;
      items.forEach((it, idx) => {
        doc.fillColor(color).circle(x + 20, yy + 5, 2).fill();
        doc.font(BODY).fontSize(10.5).fillColor(C.ink).text(t(clip(it, 150)), x + 30, yy, { width: colW - 46 });
        yy += hs[idx];
      });
    });
    y = top + Math.max(maxH, 150) + 12;
    const foot = r.conditions.length
      ? `${r.verdict === "DO_NOT_PROCEED" ? "What would change this" : "Conditions"}: ${r.conditions.slice(0, 3).map((x) => clip(x, 90)).join("  |  ")}`
      : r.nextSteps.length ? `Next: ${r.nextSteps.slice(0, 3).map((x) => clip(x, 90)).join("  |  ")}` : "";
    if (foot) body(foot, { color: C.slate, size: 10.5 });
  }

  // Problem / solution --------------------------------------------------------------------
  if (has(i.problem)) {
    page("The problem", "Why this is worth solving", "The problem");
    body(clip(i.problem, 700), { font: HEAD, size: 15, color: C.navy });
    const imp = bullets(i.benefits, 5, 130);
    if (imp.length) { heading("What improves"); list(imp); }
  }
  if (has(i.solution)) {
    page("Proposed solution", "What we would build and how it creates value", "Solution");
    body(clip(i.solution, 700), { font: HEAD, size: 15, color: C.navy });
    const ben = bullets(i.benefits, 5, 130);
    if (ben.length) { heading("Expected benefits"); list(ben); }
    if (has(i.recommendedTechnology)) { heading("Recommended technology"); body(clip(i.recommendedTechnology, 300), { color: C.slate }); }
  }

  // Market research ---------------------------------------------------------------------------
  if (research) {
    page("Market opportunity", research.webSearched ? "AI-assisted research with cited sources" : "AI-assisted research from general knowledge - verify figures before relying on them", "Market");
    body(clip(research.summary, 520), { color: C.ink });
    if (has(research.marketSize)) { heading("Market size"); body(clip(research.marketSize, 320), { color: C.slate }); }
    if (research.trends.length) { heading("Trends"); list(research.trends.slice(0, 5).map((x) => clip(x, 150))); }
    if (research.competitors.length) {
      heading("Competitors");
      table(["Competitor", "What they offer", "Pricing"], research.competitors.slice(0, 6).map((c) => [clip(c.name, 40), clip(c.what, 130), clip(c.pricing || "n/a", 50)]), [150, 520, 202]);
    }
    if (research.webSearched && research.sources.length) {
      heading("Sources");
      list(research.sources.slice(0, 6).map((s) => `${clip(s.title || s.url, 70)} - ${clip(s.url, 80)}`), { size: 8.5, color: C.slate });
    }
    if (has(research.positioning) || research.risks.length) {
      page("Positioning & risks", "How this idea stands against the market", "Positioning");
      if (has(research.customers)) { heading("Customers"); body(clip(research.customers, 320), { color: C.slate }); }
      if (has(research.positioning)) { heading("Positioning"); body(clip(research.positioning, 380), { color: C.slate }); }
      if (research.risks.length) { heading("Market risks", C.redInk); list(research.risks.slice(0, 5).map((x) => clip(x, 150))); }
    }
  }

  // Feasibility ---------------------------------------------------------------------------------
  if (i.feasibilityScore != null || has(i.feasibilityNotes) || has(i.infrastructure)) {
    page("Feasibility & approach", "Can it be done with the people, technology and materials available?", "Feasibility");
    if (i.feasibilityScore != null) {
      card(M, y, 160, 70, C.blueTint);
      doc.font(HEAD).fontSize(28).fillColor(C.navy).text(`${i.feasibilityScore}/100`, M + 14, y + 10, { width: 140, lineBreak: false });
      doc.font(BODY).fontSize(10).fillColor(C.slate).text("Feasibility score", M + 14, y + 48, { lineBreak: false });
      y += 84;
    }
    if (i.recommendation?.feasibilityRationale) body(clip(i.recommendation.feasibilityRationale, 360), { color: C.ink });
    if (has(i.feasibilityNotes)) { heading("Assessment"); list(bullets(i.feasibilityNotes, 5, 170)); }
    if (has(i.infrastructure)) { heading("Materials & infrastructure"); list(bullets(i.infrastructure, 5, 150)); }
  }

  // Cost -----------------------------------------------------------------------------------------
  if (cost) {
    page("Total cost", "What it takes to build and to run", "Cost");
    const rows: string[][] = [];
    if (cost.materials > 0) rows.push(["Materials", money(cost.materials)]);
    if (cost.labor > 0) rows.push(["Labour", money(cost.labor)]);
    if (cost.implementation > 0) rows.push(["Implementation", money(cost.implementation)]);
    if (cost.contingency > 0) rows.push(["Contingency", money(cost.contingency)]);
    rows.push(["One-time total", money(cost.oneTimeTotal)]);
    rows.push(["Ongoing support (per year)", money(cost.ongoingAnnual)]);
    rows.push(["First-year total", money(cost.firstYearTotal)]);
    table(["Item", "Amount"], rows, [560, 312], { boldLast: true });
    if (cost.licenses > 0) body(`Includes about ${money(cost.licenses)} of licences and subscriptions.`, { color: C.slate, size: 10 });
  }

  // Savings ---------------------------------------------------------------------------------------
  if (cost && i.plan && i.plan.savings.length) {
    page("Reducing cost with AI", "Where AI and smarter sourcing can bring the estimate down", "Cost reduction");
    const total = totalSavings(i.plan);
    body(`Potential first-year saving: ${money(total)} (${Math.round((total / cost.firstYearTotal) * 100)}% of the estimate).`, { font: BOLD, size: 12, color: C.greenInk });
    table(["Lever", "How it works", "Saving", "Risk / trade-off"], i.plan.savings.map((s) => [clip(s.lever, 50), clip(s.how, 150), money(s.estimatedSaving), clip(s.risk, 100)]), [170, 360, 90, 252]);
  }
  if (i.plan && i.plan.partnerships.length) {
    page("Partnership opportunities", "Partners that could cut cost, speed delivery or open distribution", "Partnerships");
    for (const p of i.plan.partnerships.slice(0, 5)) {
      heading(p.partner);
      body([p.role, p.benefit && `Benefit: ${p.benefit}`, p.caution && `Watch: ${p.caution}`].filter(Boolean).join("  "), { color: C.slate, size: 10.5 });
    }
  }

  // Projection ------------------------------------------------------------------------------------
  const proj = cost && i.plan?.projection ? computeProjection(cost, i.plan.projection) : null;
  if (proj) {
    page("Three-year outlook: cost vs revenue", "Illustrative projection - see Appendix B for assumptions", "Projection");
    const yr = proj.years;
    table(["", "Year 1", "Year 2", "Year 3"], [
      ["Revenue", ...yr.map((x) => money(x.revenue))], ["Cost", ...yr.map((x) => money(x.cost))],
      ["Net", ...yr.map((x) => money(x.net))], ["Cumulative", ...yr.map((x) => money(x.cumulative))],
    ], [292, 193, 193, 194]);
    // simple paired bars
    const max = Math.max(1, ...yr.flatMap((x) => [x.revenue, x.cost]));
    const baseY = Math.min(y + 130, bottom - 6), bh = 110, bw = 38;
    yr.forEach((x, k) => {
      const gx = M + 40 + k * 200;
      const hc = Math.round((x.cost / max) * bh), hr = Math.round((x.revenue / max) * bh);
      doc.rect(gx, baseY - hc, bw, hc).fill(C.muted);
      doc.rect(gx + bw + 6, baseY - hr, bw, hr).fill(C.navy);
      doc.font(BODY).fontSize(9).fillColor(C.slate).text(`Year ${x.year}`, gx, baseY + 4, { width: bw * 2 + 6, align: "center", lineBreak: false });
    });
    doc.rect(W - M - 210, baseY - bh, 10, 10).fill(C.muted); doc.font(BODY).fontSize(9).fillColor(C.slate).text("Cost", W - M - 195, baseY - bh, { lineBreak: false });
    doc.rect(W - M - 210, baseY - bh + 16, 10, 10).fill(C.navy); doc.text("Revenue", W - M - 195, baseY - bh + 16, { lineBreak: false });
    const be = proj.breakEvenYear ? `Breaks even in year ${proj.breakEvenYear}.` : "Does not break even within 3 years.";
    doc.font(BOLD).fontSize(11).fillColor(proj.breakEvenYear ? C.greenInk : C.sandInk).text(`${be} Cumulative net after 3 years: ${money(yr[2].cumulative)}.`, W - M - 330, baseY - 40, { width: 330, align: "right" });
    y = H; // nothing else on this page
  }

  // Market sizing / unit economics -----------------------------------------------------------------
  const m = i.market;
  if (m && (m.tam || m.sam || m.som)) {
    page("Market sizing", has(m.prediction) ? clip(m.prediction, 170) : "How big the opportunity is, and how much we could capture", "Market sizing");
    const w = (W - 2 * M - 28) / 3;
    ([["TAM", "Total addressable market", m.tam], ["SAM", "Serviceable market", m.sam], ["SOM", "Realistic share", m.som]] as [string, string, number | null][])
      .forEach(([k, l, v], idx) => {
        if (!v) return;
        const x = M + idx * (w + 14);
        card(x, y, w, 90, C.blueTint);
        doc.font(BOLD).fontSize(11).fillColor(C.amber).text(k, x + 14, y + 10, { lineBreak: false });
        doc.font(HEAD).fontSize(24).fillColor(C.navy).text(money(v), x + 14, y + 28, { width: w - 28, lineBreak: false });
        doc.font(BODY).fontSize(9.5).fillColor(C.slate).text(l, x + 14, y + 64, { lineBreak: false });
      });
    y += 106;
    if (has(m.analysis)) body(clip(m.analysis, 420), { color: C.slate });
  }
  const u = i.unit;
  if (u && u.price && u.materialCost != null) {
    page("Unit economics", "What each unit earns before people and overhead", "Unit economics");
    const rows: string[][] = [["Selling price", money(u.price)], ["Material cost per unit", money(u.materialCost)], ["Gross profit per unit", money(u.price - u.materialCost)]];
    if (u.marginPercent != null) rows.push(["Target margin", `${u.marginPercent}%`]);
    if (u.monthlyVolume) rows.push(["Target monthly volume", String(u.monthlyVolume)], ["Monthly gross profit", money((u.price - u.materialCost) * u.monthlyVolume)]);
    table(["Measure", "Value"], rows, [560, 312]);
  }

  // SWOT ----------------------------------------------------------------------------------------------
  {
    const q: [string, string | null, string, string][] = [
      ["Strengths", i.swot.strengths, C.green, C.greenInk], ["Weaknesses", i.swot.weaknesses, C.red, C.redInk],
      ["Opportunities", i.swot.opportunities, C.blueTint, C.navy], ["Threats", i.swot.threats, C.sand, C.sandInk],
    ];
    if (q.some(([, v]) => has(v))) {
      page("SWOT analysis", undefined, "SWOT");
      const cw = (W - 2 * M - 14) / 2, chh = (bottom - y - 14) / 2;
      q.forEach(([title, v, fill, ink], k) => {
        const x = M + (k % 2) * (cw + 14), yy = y + Math.floor(k / 2) * (chh + 14);
        card(x, yy, cw, chh, fill);
        doc.font(HEAD).fontSize(13).fillColor(ink).text(title, x + 14, yy + 8, { lineBreak: false });
        const items = bullets(v, 4, 110).map((x) => x.replace(/^[-*]\s+/, ""));
        let ty = yy + 30;
        for (const it of items) {
          doc.font(BODY).fontSize(11.5);
          const h = doc.heightOfString(t(it), { width: cw - 40 }) + 4;
          if (ty + h > yy + chh - 6) break;
          doc.fillColor(ink).circle(x + 20, ty + 5, 2).fill();
          doc.font(BODY).fontSize(11.5).fillColor(C.ink).text(t(it), x + 30, ty, { width: cw - 44 });
          ty += h;
        }
      });
      y = H;
    }
  }

  // Roadmap ---------------------------------------------------------------------------------------------
  {
    const steps = extractRoadmapSteps(i.roadmap).slice(0, 4);
    if (steps.length >= 2) {
      page("Roadmap", "How we get from decision to delivery", "Roadmap");
      const fills = [C.navy, C.blue, C.amber, C.navyDeep];
      const w = (W - 2 * M - (steps.length - 1) * 14) / steps.length, h = bottom - y - 10;
      steps.forEach((s, k) => {
        const x = M + k * (w + 14), f = fills[k % fills.length], ink = f === C.amber ? C.navy : C.white;
        card(x, y, w, h, f);
        doc.font(HEAD).fontSize(15).fillColor(ink).text(`Phase ${k + 1}`, x + 14, y + 14, { lineBreak: false });
        doc.font(BODY).fontSize(11).fillColor(ink).text(t(clip(s, 190)), x + 14, y + 44, { width: w - 28, height: h - 56 });
      });
      y = H;
    }
  }

  // The ask -----------------------------------------------------------------------------------------------
  if (has(i.ask.decision)) {
    page("The ask", "The decision we need", "The ask", true);
    const aw = funding ? W - 2 * M - 190 : W - 2 * M;
    card(M, y, aw, 100, C.navyDeep);
    doc.font(HEAD).fontSize(16).fillColor(C.white).text(t(clip(i.ask.decision, 240)), M + 16, y + 12, { width: aw - 32, height: 78 });
    if (funding) {
      card(M + aw + 14, y, 176, 100, C.amber);
      doc.font(HEAD).fontSize(22).fillColor(C.navy).text(money(funding), M + aw + 24, y + 26, { width: 156, lineBreak: false });
      doc.font(BODY).fontSize(10).fillColor(C.navy).text("Funding requested", M + aw + 24, y + 62, { lineBreak: false });
    }
    y += 116;
    const items: [string, string | null][] = [["Team needed", i.ask.team], ["Timeline", i.ask.timeline], ["If approved", i.ask.ifApproved], ["If declined", i.ask.ifDeclined]];
    for (const [k, v] of items) {
      if (!has(v)) continue;
      ensure(40);
      doc.font(BOLD).fontSize(11).fillColor(C.amber).text(k.toUpperCase(), M, y, { characterSpacing: 1, lineBreak: false });
      y += 15;
      body(clip(v, 260), { color: C.white, size: 11 });
      y += 4;
    }
  }

  // Appendices -----------------------------------------------------------------------------------------------
  if (cost && i.costLines.length) {
    page("Appendix A - How the cost was estimated", "Every line behind the total", "Appendix");
    if (has(i.plan?.costAssumptions)) body(clip(i.plan!.costAssumptions, 420), { color: C.slate, size: 10.5 });
    table(["Category", "Item", "Amount", "Basis"], i.costLines.slice(0, 40).map((c) => [c.category.replace("_", " ").toLowerCase(), clip(c.name, 60), money(c.amount), clip(c.notes ?? "", 120)]), [120, 260, 90, 402]);
  }
  if (proj && i.plan?.projection) {
    page("Appendix B - Projection method & assumptions", "How the three-year outlook was built", "Appendix");
    body(`Year 1 cost = one-time investment (${money(cost!.oneTimeTotal)}) + annual ongoing cost (${money(cost!.ongoingAnnual)}) + ${i.plan.projection.variableCostPercent}% of revenue. Years 2-3 = ongoing cost + ${i.plan.projection.variableCostPercent}% of revenue.`, { color: C.slate, size: 10.5 });
    heading("Assumptions");
    list(i.plan.projection.assumptions.slice(0, 8).map((x) => clip(x, 180)));
    body("Illustrative projection, not a forecast guarantee.", { font: ITAL, color: C.muted, size: 9.5 });
  }

  doc.end();
  return done;
}
