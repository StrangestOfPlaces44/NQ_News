// NQ / MNQ weekly report. Rebuilt from live data; Vercel caches it for an hour.
const FEED = "https://nfs.faireconomy.media/ff_calendar_thisweek.json";

// Earnings shown only for these symbols. Edit to taste.
const WATCH = ["NVDA","AAPL","MSFT","AMZN","GOOGL","GOOG","META","AVGO","TSLA","COST",
  "NFLX","AMD","MU","PLTR","CSCO","TMUS","ASML","QCOM","INTC","AMAT","LRCX","ADBE"];

// US stock market holidays and early closes. Add the next year each December.
const CLOSURES = {
  "2026-12-25":"closed","2027-01-01":"closed","2027-01-18":"holiday","2027-02-15":"holiday",
  "2027-03-26":"holiday","2027-05-31":"holiday","2027-06-18":"holiday","2027-07-05":"holiday",
  "2027-09-06":"holiday","2027-11-25":"holiday","2027-11-26":"early","2027-12-24":"closed"
};
const LAST_CLOSURE_YEAR = 2027;

const CME_HOURS = "https://www.cmegroup.com/trading-hours.html";
const CME_ROLL = "https://www.cmegroup.com/trading/equity-index/rolldates.html";
const LABEL = { h: "High", m: "Medium", l: "Low" };

const day = (iso) => new Date(iso + "T12:00:00Z");
const iso = (d) => d.toISOString().slice(0, 10);
const add = (s, n) => { const d = day(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const fmt = (s, o) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...o }).format(day(s));
const etDate = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(d);
const etTime = (d) => new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" }).format(d);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// Monday of the week containing s. Saturday and Sunday count toward the next week.
export function monday(s) {
  const w = day(s).getUTCDay();
  return add(s, w === 0 ? 1 : w === 6 ? 2 : 1 - w);
}

// CME equity index roll: Monday before the third Friday of Mar, Jun, Sep, Dec.
export function rollDate(year, month) {
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const thirdFriday = 1 + ((5 - first + 7) % 7) + 14;
  return iso(new Date(Date.UTC(year, month - 1, thirdFriday - 4)));
}
export function nextRoll(from) {
  const y = Number(from.slice(0, 4));
  return [y, y + 1].flatMap((yr) => [3, 6, 9, 12].map((m) => rollDate(yr, m))).find((d) => d >= from);
}

async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { "User-Agent": "nq-weekly-report" } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

function explain(title) {
  const t = title.toLowerCase();
  if (t.includes("fomc") || t.includes("federal funds")) return "Federal Reserve event. Can cause fast, two-way moves.";
  if (t.includes("cpi") || t.includes("pce") || t.includes("ppi")) return "Inflation data. Shifts interest rate expectations.";
  if (t.includes("non-farm") || t.includes("unemployment") || t.includes("jolts")) return "Labor market data.";
  if (t.includes("pmi")) return "Business activity survey.";
  if (t.includes("crude oil")) return "Watch if oil is driving inflation headlines.";
  return "";
}

export function parseEvents(feed) {
  return feed.filter((e) => e.country === "USD" && !isNaN(Date.parse(e.date))).map((e) => {
    const d = new Date(e.date);
    const holiday = e.impact === "Holiday";
    const level = e.impact === "High" ? "h" : e.impact === "Medium" ? "m" : "l";
    const numbers = [e.forecast && `Forecast ${e.forecast}`, e.previous && `Previous ${e.previous}`].filter(Boolean).join(", ");
    return { date: etDate(d), sort: d.getTime(), time: holiday ? "All day" : etTime(d), level, name: e.title,
      note: [explain(e.title), numbers].filter(Boolean).join(" ") };
  });
}

export function render({ events, earnings, today, calendarError }) {
  // Follow the week the feed covers, so the dates always match the events.
  const weekdays = events.filter((e) => ![0, 6].includes(day(e.date).getUTCDay()));
  const start = weekdays.length ? monday(weekdays.map((e) => e.date).sort()[0]) : monday(today);
  const days = [0, 1, 2, 3, 4].map((n) => add(start, n));
  const roll = nextRoll(start);
  const rolling = days.includes(roll);
  const short = (d) => fmt(d, { weekday: "short" });
  const md = (d) => fmt(d, { month: "short", day: "numeric" });
  const long = (d) => fmt(d, { month: "short", day: "numeric", year: "numeric" });

  const perDay = days.map((date) => {
    const list = events.filter((e) => e.date === date);
    const c = CLOSURES[date];
    if (c) list.unshift({ sort: 0, time: "All day", level: "h", link: CME_HOURS,
      name: c === "early" ? "Early close" : c === "closed" ? "Market closed" : "US stock market holiday",
      note: c === "early" ? "Shortened session. Check CME hours." : c === "closed" ? "No regular session." : "Futures may halt early or close. Check CME hours." });
    if (date === roll) list.unshift({ sort: -1, time: "All day", level: "h", link: CME_ROLL,
      name: "NQ / MNQ contract roll", note: "Volume moves to the next quarterly contract. Check your chart and order symbol." });
    for (const r of earnings.list.filter((x) => x.date === date))
      list.push({ sort: Number.MAX_SAFE_INTEGER, level: "h", name: `${r.symbol} earnings`, note: "",
        time: r.hour === "bmo" ? "Before open" : r.hour === "amc" ? "After close" : "Time TBA" });
    return { date, list: list.sort((a, b) => a.sort - b.sort) };
  });

  const high = perDay.flatMap(({ date, list }) => list.filter((e) => e.level === "h").map((e) => `<li><b>${short(date)}:</b> ${esc(e.name)} (${e.time})</li>`));
  const reports = earnings.list.filter((r) => days.includes(r.date)).map((r) => `${r.symbol} (${short(r.date)})`);
  const earningsLine = earnings.error ? esc(earnings.error) : reports.length ? esc(reports.join(", ")) : "No watchlist companies report this week.";
  const headline = calendarError ? "Economic calendar is unavailable."
    : high.length ? `${high.length} high-impact item${high.length > 1 ? "s" : ""} this week.` : "A light week with no high-impact items listed.";

  const strip = perDay.map(({ date, list }) => {
    const level = list.some((e) => e.level === "h") ? "h" : list.some((e) => e.level === "m") ? "m" : "l";
    const tag = CLOSURES[date] === "closed" ? "Closed" : date === roll ? "Roll" : { h: "High", m: "Medium", l: "Light" }[level];
    return `<a href="#${short(date).toLowerCase()}" class="day"><b>${short(date)}</b><small>${md(date)}</small><i class="tag ${level}">${tag}</i></a>`;
  }).join("");

  const cards = perDay.map(({ date, list }) => `<section id="${short(date).toLowerCase()}"><h2>${short(date)} <span>${md(date)}</span></h2><ul>${
    list.map((e) => `<li class="ev ${e.level}"><time>${e.time}</time><div><h3>${esc(e.name)} <span class="tag ${e.level}">${LABEL[e.level]}</span></h3>${
      e.note || e.link ? `<p>${esc(e.note)}${e.link ? ` <a href="${e.link}">CME</a>` : ""}</p>` : ""}</div></li>`).join("")
    || `<li class="ev"><time></time><div><p>Nothing listed.</p></div></li>`}</ul></section>`).join("");

  const updated = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", dateStyle: "medium", timeStyle: "short" }).format(new Date());
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>NQ weekly news report</title>
<style>
/* summary, day strip, then day-by-day timeline */
:root{--bg:#f4f7fa;--card:#fff;--fg:#15202b;--mut:#566677;--line:#d8e0e8;--acc:#0b6aa2;--h:#b42318;--m:#8a5300;--l:#566677}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--bg:#0e151d;--card:#17212c;--fg:#e7eef5;--mut:#9aabbc;--line:#2a3947;--acc:#6cc4f5;--h:#ff8a80;--m:#f0b453;--l:#9aabbc;color-scheme:dark}}
:root[data-theme="dark"]{--bg:#0e151d;--card:#17212c;--fg:#e7eef5;--mut:#9aabbc;--line:#2a3947;--acc:#6cc4f5;--h:#ff8a80;--m:#f0b453;--l:#9aabbc;color-scheme:dark}
body{background:var(--bg);color:var(--fg);font:15px/1.5 system-ui,sans-serif}
main{max-width:760px;margin:auto;padding-block:24px;padding-inline:16px}
h1{margin:0;font-size:1.7rem;line-height:1.2} h2{font-size:1.15rem;margin:28px 0 8px} h2 span{color:var(--mut);font-weight:400} h2 em{display:block;font:400 .85rem system-ui;color:var(--mut)}
h3{font-size:1rem;margin:0} p{margin:4px 0} a{color:var(--acc)} .mut,.ev p{color:var(--mut)}
.box{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:14px 16px;margin-top:16px} .box h2{margin-top:0} .box ul{padding-left:18px;margin:6px 0}
.strip{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px;margin-top:12px}
.day{background:var(--card);border:1px solid var(--line);border-radius:8px;text-align:center;padding:8px 2px;text-decoration:none;color:var(--fg);display:flex;flex-direction:column;align-items:center;gap:2px}
.tag{font:600 .7rem system-ui;font-style:normal;border:1px solid;border-radius:99px;padding:0 6px;white-space:nowrap} .tag.h{color:var(--h)} .tag.m{color:var(--m)} .tag.l{color:var(--l)}
section{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:14px 16px 2px;margin-top:16px;scroll-margin-top:12px} section h2{margin-top:0}
section ul{list-style:none;padding:0;margin:0}
.ev{display:grid;grid-template-columns:76px minmax(0,1fr);gap:12px;padding:12px 0;border-top:1px solid var(--line)} time{font-variant-numeric:tabular-nums;font-weight:600}
label{display:block;margin-top:20px} main:has(#f:checked) .ev.l{display:none}
body{margin:0}
.alert{border:2px solid var(--h);border-radius:8px;padding:12px 16px;margin-top:16px;font-weight:600}
</style></head><body><main>
<h1>NQ / MNQ week ahead</h1>
<p class="mut">${md(days[0])} to ${long(days[4])}. All times Eastern. Updated ${updated}.</p>
${calendarError ? `<div class="alert">The economic calendar could not be loaded, so events are missing. Check another calendar and reload in a few minutes.</div>` : ""}
${rolling ? `<div class="alert">Contract roll this week: NQ and MNQ roll on ${short(roll)} ${md(roll)}.</div>` : ""}
${Number(days[4].slice(0, 4)) > LAST_CLOSURE_YEAR ? `<div class="alert">The holiday list needs updating for this year.</div>` : ""}
<div class="box"><h2>The week in brief</h2><p>${headline}</p><ul>${high.join("")}
${rolling ? "" : `<li><b>Contract roll:</b> None this week. NQ and MNQ next roll ${short(roll)} ${long(roll)} (<a href="${CME_ROLL}">CME</a>).</li>`}
<li><b>Earnings:</b> ${earningsLine}</li></ul></div>
<nav class="strip">${strip}</nav>
<label><input type="checkbox" id="f"> Hide low-impact events</label>
${cards}
<p class="mut">Economic events and impact ratings from <a href="https://www.forexfactory.com/calendar">Forex Factory</a>. Schedules can change. Not trading advice.</p>
</main></body></html>`;
}

export default async function handler(req, res) {
  const today = etDate(new Date());
  let events = [], calendarError = false;
  try {
    events = parseEvents(await getJson(FEED));
    if (!events.length) throw new Error("No US events in feed");
  } catch (err) { console.error("Calendar:", err.message); calendarError = true; }

  const earnings = { list: [], error: "" };
  const key = process.env.FINNHUB_API_KEY;
  if (!key) earnings.error = "Not connected yet.";
  else try {
    const first = events.map((e) => e.date).filter((d) => ![0, 6].includes(day(d).getUTCDay())).sort()[0];
    const from = monday(first ?? today);
    const data = await getJson(`https://finnhub.io/api/v1/calendar/earnings?from=${from}&to=${add(from, 4)}&token=${key}`);
    earnings.list = (data.earningsCalendar ?? []).filter((r) => WATCH.includes(r.symbol));
  } catch (err) { console.error("Earnings:", err.message); earnings.error = "Could not load earnings."; }

  const failed = calendarError || (key && earnings.error);
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", failed ? "s-maxage=300" : "s-maxage=3600, stale-while-revalidate=600");
  res.status(200).send(render({ events, earnings, today, calendarError }));
}
