// The Money view's body, the same in every skin: what came in, what waits
// for the owner, what leads to money, and the hour-long films. A figure
// that was not read is a dash, never 0. On the phone the copy has totals
// only: an order is counted there and shown on the Mac.

import { h, append } from "./dom.js";
import { api, PHONE, WRITES, whenShot } from "./api.js";
import { money } from "./affiliate.js";
import { andList, count, isNum, plural, when, DASH } from "./format.js";
import { readAt, toast } from "./ui.js";

const SOURCES = {
  tips: ["Tips", "tip"],
  members: ["Members", "new member"],
  sales: ["Shop sales", "sale"],
  amazon: ["Amazon earnings", "item ordered", "items ordered"],
};
const LEADS = {
  site: ["Visits to the site", "The days are counted in UTC."],
  shop: ["Clicks to the shop", null],
  tip: ["Clicks to the tip page", null],
  amazon: ["Clicks to Amazon", null],
};
const NOT_SET_UP = "its sign-in is not set up on this Mac";
// Why a source's last read did not work, for its owner.
const STATES = {
  signin: "it needs its sign-in renewed",
  allow: "this Mac has to allow the read once",
  missing: "the program that reads it is not installed",
  profile: NOT_SET_UP,
  timeout: "it gave no answer in time",
  failed: "the last answer could not be read",
  never: "it has not been read yet",
};
const FILM = {
  out: ["Out", "good"],
  scheduled: ["Scheduled", "neutral"],
  ready: ["Uploaded, no time set", "neutral"],
  checking: ["Uploaded, being checked", "neutral"],
  uploading: ["Uploading", "neutral"],
  refused: ["Upload refused", "serious"],
  planned: ["Planned, not uploaded yet", "neutral"],
  late: ["Not seen on YouTube yet", "warning"],
  unknown: ["State not read", "neutral"],
};
/** Films to come that show before the rest are folded away. */
const NEXT = 5;

const amount = (v, currency) => (v == null ? DASH : money(v, currency || "USD"));
const nameOf = (key) => SOURCES[key][0].toLowerCase();
const day = (iso) => when(iso, { month: "short", day: "numeric", year: "numeric" });
/** A shop record's day, as Buy Me a Coffee wrote it: it names no time zone. */
const shopDay = (at) => (at ? day(`${at.slice(0, 10)}T12:00:00`) : "no date given");

/** An address another service gave, when it is one to link to; else null. */
export function webLink(v) {
  try {
    return new URL(v).protocol === "https:" ? v : null;
  } catch {
    return null;
  }
}

const state = (tone, words) => h("span", { class: `cp-state cp-tone-${tone}` }, h("span", { class: "cp-state-dot", "aria-hidden": "true" }), words);

function section(title, note, ...body) {
  return h("section", { class: "cp-card cp-money-card" }, h("div", { class: "cp-card-head" }, h("h2", { class: "cp-money-title", tabindex: "-1" }, title), note), h("div", { class: "cp-card-body" }, ...body));
}

/** What a sum leaves out, in words; nothing when it leaves nothing out. */
export const without = (keys) => (keys?.length ? `without ${andList(keys.map(nameOf))}, not known` : "");

/** What stands under one source: its counts, and why a figure is missing. */
export function incomeNote(i) {
  const out = [];
  if (i.key === "members") {
    if (isNum(i.active) && i.active > 0) out.push(`${plural(i.active, "member")} now${i.monthly == null ? "" : `, paying ${money(i.monthly, i.currency || "USD")} a month`}. Buy Me a Coffee does not say what they have paid so far`);
  }
  if (i.unread) out.push(`${plural(i.unread, "record")} came in a form this portal cannot read yet: look on Buy Me a Coffee`);
  if (i.key === "amazon" && i.since) out.push(`in total since ${day(`${i.since}T12:00:00`)}`);
  if (i.key === "amazon" && i.days_missing > 0 && isNum(i.month_count)) out.push(`${plural(i.days_missing, "day")} of this month not read`);
  if (i.pay_later) out.push("payment information not filled in yet: Amazon needs it once something is earned");
  if (STATES[i.state]) out.push(`${i.read_at ? "not up to date" : "not read"}: ${STATES[i.state]}`);
  return out.map((x) => `${x[0].toUpperCase()}${x.slice(1)}.`).join(" ");
}

function cameIn(m) {
  const cur = m.sum.currency;
  const month = new Date(`${m.month}-15T12:00:00`).toLocaleDateString(undefined, { month: "long", year: "numeric" });
  const big = (label, v, left) => h("div", { class: "cp-money-big" }, h("p", { class: "cp-money-label" }, label), h("p", { class: "cp-money-n" }, amount(v, cur)), left.length && v != null ? h("p", { class: "cp-small cp-muted" }, without(left)) : null);
  const rows = m.income
    .filter((i) => i.state !== "off")
    .map((i) => {
      const [name, one, many] = SOURCES[i.key];
      const cell = (v, n) => h("td", {}, h("span", { class: "cp-money-amount" }, amount(v, i.currency)), h("span", { class: "cp-money-count" }, isNum(n) ? plural(n, one, many) : "not read"));
      const total = i.key === "members" && isNum(i.total_count) ? h("td", {}, h("span", { class: "cp-money-amount" }, amount(i.total, i.currency)), h("span", { class: "cp-money-count" }, `${plural(i.total_count, "member")} so far`)) : cell(i.total, i.total_count);
      const note = incomeNote(i);
      return [
        h("tr", {}, h("th", { scope: "row" }, name, h("span", { class: "cp-money-read" }, readAt(i.read_at, { every: i.key === "amazon" ? 24 : 1 }))), cell(i.month, i.month_count), total),
        note ? h("tr", { class: "cp-money-note" }, h("td", { colspan: 3 }, note)) : null,
      ];
    });
  if (!rows.length) return section("What came in", null, h("p", { class: "cp-muted" }, "No source of money is set up in this portal."));
  return section(
    "What came in",
    null,
    h("div", { class: "cp-money-bigs" }, big(month, m.sum.month, m.sum.month_without), big("In total", m.sum.total, m.sum.total_without)),
    h("table", { class: "cp-money-table" }, h("thead", {}, h("tr", {}, h("th", { scope: "col" }, h("span", { class: "cp-sr" }, "Source")), h("th", { scope: "col" }, "This month"), h("th", { scope: "col" }, "In total"))), h("tbody", {}, rows)),
    h("p", { class: "cp-small cp-muted" }, "Tips and sales are what people paid, before Buy Me a Coffee's fee."),
  );
}

const PLACE = { shop: "Buy Me a Coffee", amazon: "Amazon", website: "The site's visitor counts" };

/** A thing that waits, as [title, detail, remedy]. Buyers' names and words are text. */
export function needWords(n) {
  if (n.kind === "order") {
    const price = n.amount == null ? "amount not read" : money(n.amount, n.currency || "USD");
    return [`New order: ${n.item || "listing not named"}`, [price, shopDay(n.at), n.who && `from ${n.who}`].filter(Boolean).join(" · "), null];
  }
  if (n.kind === "slots") return [`${n.item || "A listing"}: ${slotWords(n.left, n.slots).toLowerCase()}`, n.left === 0 ? "Nobody can order it until you add slots." : null, null];
  if (n.source === "listings") return ["The shop's listings need you", `They stand still: ${n.state === "profile" ? NO_BROWSER : "the browser they are read through is signed out of Buy Me a Coffee"}.`, n.remedy];
  if (n.kind === "payout") return ["Amazon: about getting paid", n.words || "Amazon has a notice about your payment or tax details. Open Amazon Associates to read it.", null];
  if (n.kind === "unread") return [`${PLACE[n.source]} could not be read`, "A new order would not show here until it can.", n.remedy];
  return [`${PLACE[n.source]} needs you`, `Its figures stand still: ${STATES[n.state] || STATES.signin}.`, n.remedy];
}

const ATTENTION = "Needs attention";
function focusAttention() {
  for (const t of document.querySelectorAll(".cp-money-title")) if (t.textContent === ATTENTION) t.focus();
}

function order(n, again) {
  const [title, detail] = needWords(n);
  let act = null;
  if (n.id && WRITES) {
    act = h("button", { type: "button", class: "cp-primary" }, "Mark as handled");
    act.addEventListener("click", async () => {
      act.disabled = true;
      try {
        await api.handleOrder(n.id, true);
        toast("Marked as handled", "good");
        await again();
        // The button went with its order: the keyboard goes on from its section.
        focusAttention();
      } catch (e) {
        act.disabled = false;
        toast(`Not saved: ${e.message}`, "critical");
      }
    });
  } else if (n.id) act = h("p", { class: "cp-small cp-muted" }, "Once it is done, run ", h("code", {}, `creator-portal money handled ${n.id}`), " on this Mac.");
  return h("li", {}, state("warning", h("strong", {}, title)), h("p", {}, detail), n.words ? h("blockquote", { class: "cp-money-words" }, n.words) : null, act);
}

function attention(m, again) {
  // Slots left are for the owner to know; only none left needs anything.
  const calm = (n) => n.kind === "slots" && n.left !== 0;
  const items = m.needs.filter((n) => !calm(n)).map((n) => {
    if (n.kind === "order") return order(n, again);
    const [title, detail, remedy] = needWords(n);
    const says = n.kind === "payout" && n.words;
    return h("li", {}, state(n.kind === "unread" ? "warning" : "serious", h("strong", {}, title)), says ? h("p", {}, "Amazon says:") : detail ? h("p", {}, detail) : null, says ? h("blockquote", { class: "cp-money-words" }, n.words) : null, remedy && !PHONE ? h("p", { class: "cp-small" }, "Run ", h("code", {}, remedy), " on this Mac.") : null);
  });
  if (PHONE && m.orders) items.unshift(h("li", {}, state("warning", h("strong", {}, `${plural(m.orders, "order")} not handled yet`)), h("p", {}, "Open the portal on your Mac to see it.")));
  return section(ATTENTION, null, items.length ? h("ul", { class: "cp-money-needs" }, items) : h("p", {}, state("good", "Nothing waits for you.")), m.needs.filter(calm).map((n) => h("p", { class: "cp-muted" }, needWords(n)[0])));
}

const LISTING = { live: ["On sale", "good"], off: ["Taken off sale", "neutral"], draft: ["Draft", "neutral"] };

/** A listing's slots, in words; null when it takes any number of orders. */
export function slotWords(left, total) {
  if (!isNum(left)) return "Slots left: not read";
  if (left === 0) return "No slots left";
  return isNum(total) ? `${left} of ${plural(total, "slot")} left` : `${plural(left, "slot")} left`;
}

const NO_BROWSER = "no signed-in browser is set up for it on this Mac";
const SHOP_STATES = {
  busy: "the browser it is read through was in use",
  profile: NO_BROWSER,
  down: "Buy Me a Coffee did not answer",
};

/** Why the listings are not as of the last hour, or were never read. */
export function shopNote(s) {
  if (s.state === "off") return "Buy Me a Coffee is not set up in this portal.";
  const why = SHOP_STATES[s.state] || STATES[s.state];
  if (!why) return "";
  return s.listings ? `Not up to date: ${why}.` : `Not read: ${why}.`;
}

/** A listing's picture: an empty square until there is one. */
function shot(l) {
  const box = h("span", { class: "cp-money-nopic cp-art-wait", "aria-hidden": "true" });
  whenShot(l, (url) => {
    box.classList.remove("cp-art-wait");
    if (url) box.replaceChildren(h("img", { src: url, alt: "", width: 96, height: 96, loading: "lazy" }));
  });
  return box;
}

function listing(l) {
  const title = l.title || "Listing with no title";
  const [words, tone] = LISTING[l.state] || ["State not read", "neutral"];
  const price = l.price == null ? "Price not read" : `${l.sign || ""}${l.price}`;
  return h(
    "li",
    {},
    shot(l),
    h(
      "div",
      {},
      h("p", { class: "cp-money-listing" }, webLink(l.link) ? h("a", { href: l.link, target: "_blank", rel: "noopener noreferrer" }, title) : title),
      h("p", { class: "cp-money-price" }, state(tone, words), h("strong", {}, price)),
      h("p", {}, [isNum(l.sold) ? `${count(l.sold)} sold` : "Sales not read", l.limited ? slotWords(l.slots_left, l.slots_total) : null].filter(Boolean).join(" · ")),
    ),
  );
}

function shop(m) {
  const s = m.shop || { state: "never", listings: null };
  const note = shopNote(s);
  return section(
    "The shop",
    s.read_at ? readAt(s.read_at) : null,
    note ? h("p", { class: "cp-small cp-muted" }, note) : null,
    s.listings?.length ? h("ul", { class: "cp-money-shop" }, s.listings.map(listing)) : null,
    s.listings && !s.listings.length ? h("p", { class: "cp-muted" }, "The shop has no listings.") : null,
  );
}

function leadsTo(m) {
  const rows = m.leads.map((l) => {
    const [name, note] = LEADS[l.key];
    const cells = l.counted ? [h("td", {}, count(l.week)), h("td", {}, count(l.month))] : [h("td", { colspan: 2, class: "cp-muted" }, "Not counted yet")];
    return h("tr", {}, h("th", { scope: "row" }, name, l.counted ? h("span", { class: "cp-money-read" }, readAt(l.read_at, { every: l.key === "amazon" ? 24 : 1 })) : null, note && l.counted ? h("span", { class: "cp-money-read" }, note) : null), ...cells);
  });
  return section(
    "What leads to money",
    null,
    h("table", { class: "cp-money-table" }, h("thead", {}, h("tr", {}, h("th", { scope: "col" }, h("span", { class: "cp-sr" }, "What")), h("th", { scope: "col" }, "Last 7 days"), h("th", { scope: "col" }, "This month"))), h("tbody", {}, rows)),
    m.leads.some((l) => !l.counted && (l.key === "shop" || l.key === "tip")) ? h("p", { class: "cp-small cp-muted" }, "Nothing counts clicks to the shop or the tip page today.") : null,
  );
}

function filmRow(f) {
  const [words, tone] = FILM[f.state] || FILM.unknown;
  return h(
    "tr",
    {},
    h("th", { scope: "row" }, webLink(f.url) ? h("a", { href: f.url, target: "_blank", rel: "noopener noreferrer" }, f.title) : f.title),
    h("td", {}, f.at ? day(f.at) : DASH),
    h("td", {}, state(tone, words)),
    h("td", {}, count(f.views)),
  );
}

/** The films that are out, newest first, then those to come, soonest first. */
export function filmOrder(films) {
  const at = (f) => (f.at ? new Date(f.at).getTime() : Infinity);
  return {
    out: films.filter((f) => f.state === "out").sort((a, b) => at(b) - at(a)),
    ahead: films.filter((f) => f.state !== "out").sort((a, b) => at(a) - at(b)),
  };
}

function filmTable(label, films) {
  return h(
    "table",
    { class: "cp-money-table cp-money-films" },
    h("caption", {}, label),
    h("thead", {}, h("tr", {}, ["Film", "Public", "State", "Views"].map((x) => h("th", { scope: "col" }, x)))),
    h("tbody", {}, films.map(filmRow)),
  );
}

function films(m) {
  if (!m.films) return section("Hour-long films", null, h("p", { class: "cp-muted" }, "The list of films was not read."));
  const { out, ahead } = filmOrder(m.films);
  const read = out.map((f) => f.read_at).filter(Boolean).sort()[0];
  const rest = ahead.slice(NEXT);
  return section(
    "Hour-long films",
    read ? readAt(read, { prefix: "Views " }) : null,
    h("p", { class: "cp-small cp-muted" }, "Each film's description carries the line about tips."),
    out.length ? filmTable("Out now", out) : null,
    ahead.length ? filmTable("Coming", ahead.slice(0, NEXT)) : null,
    rest.length ? h("details", {}, h("summary", {}, `${plural(rest.length, "more film")} later`), filmTable("Later", rest)) : null,
  );
}

/** Draw a Money document into `root`; `again` reads it once more. */
export function drawMoney(root, m, again = () => {}) {
  root.replaceChildren();
  if (m.problems?.length) root.append(h("p", { class: "cp-warn cp-small" }, `Not everything was read: ${m.problems.join("; ")}`));
  append(root, [cameIn(m), attention(m, again), shop(m), leadsTo(m), films(m)]);
}

/** Why there is no Money to show, in words. */
export function notRead(e) {
  if (PHONE && e.state === "missing") return "This copy was made before the Money view. Update Creator portal on your Mac; its next upload brings it.";
  return `Money was not read: ${e.message}`;
}

/** The view, read now and drawn when it answers. */
export function moneyView(root) {
  const box = h("div", { class: "cp-money" }, h("p", { class: "cp-muted" }, "Reading what came in…"));
  // Said to a screen reader; the whole view in a live region would be read out.
  const said = h("p", { class: "cp-sr", role: "status" });
  root.append(said, box);
  const load = () =>
    api
      .money()
      .then((m) => {
        if (!box.isConnected) return;
        drawMoney(box, m, load);
        said.textContent = "Money is read.";
      })
      .catch((e) => {
        if (!box.isConnected) return;
        box.replaceChildren(h("p", { class: "cp-warn" }, notRead(e)));
        said.textContent = notRead(e);
      });
  return load();
}
