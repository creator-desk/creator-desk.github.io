// The phone's copy of web/core/api.js: the same names, answered from the
// document the Mac uploaded (creator-portal-phone/v1) and the pictures that
// come after it. It asks nothing of any server and changes nothing. `make site` puts this file over the portal's.

export const SECRET = "";
export const WRITES = false;
export const PHONE = true;

export class ApiError extends Error {
  constructor(message, state, status) {
    super(message);
    this.state = state;
    this.status = status;
  }
}

let doc = null;
/** The pictures that have arrived, by name (`art/<slug>`, `face/<slug>`, `shop/<sum>`). */
let pictures = new Map();
/** What waits for one that has not. */
let waiting = new Map();
/** Whether more may still come. */
let coming = false;

/** The document every view reads. more: its pictures are in a file of their own, still to come. */
export function use(d, { more = false } = {}) {
  doc = d;
  pictures = new Map();
  waiting = new Map();
  coming = more;
}

/** A picture arrived: hand it to everything that waits for it. */
export function arrived(key, src) {
  if (!/^data:image\/(gif|png|jpeg|webp);base64,/.test(src)) return;
  pictures.set(key, src);
  const sets = waiting.get(key) || [];
  waiting.delete(key);
  for (const set of sets) set(src);
}

/**
 * No more pictures come: what still waits has none. Returns how many the
 * document names that did not come, as when only their upload failed.
 */
export function allArrived() {
  coming = false;
  const art = Object.entries(doc.designs || {}).flatMap(([slug, have]) => have.map((v) => `${v}/${slug}`));
  const shots = (doc.money?.shop?.listings || []).map((l) => l.pictured).filter(Boolean);
  const missing = new Set([...art, ...shots].filter((key) => !pictures.has(key))).size;
  const sets = [...waiting.values()].flat();
  waiting.clear();
  for (const set of sets) set("");
  return missing;
}

function whenPicture(key, set) {
  const src = pictures.get(key);
  if (src || !coming) set(src || "");
  else if (waiting.has(key)) waiting.get(key).push(set);
  else waiting.set(key, [set]);
}

// A copy made before the pictures had their own file holds them itself
// (`art`, and a listing's `image`).
export const artUrl = (slug, variant = "art") => doc?.art?.[slug]?.[variant] || pictures.get(`${variant}/${slug}`) || "";
export const whenArt = (slug, variant, set) => {
  const held = artUrl(slug, variant);
  if (held) set(held);
  else whenPicture(`${variant}/${slug}`, set);
};
export const whenShot = (listing, set) => {
  if (listing.image || !listing.pictured) set(listing.image || "");
  else whenPicture(listing.pictured, set);
};
export const tuneUrl = () => "";
/** Whether this copy carries other people's names and comments. */
export const hasPeople = () => !!doc?.people;

/** Nothing to forget: the one document is the page's only reading. */
export function forget() {}

const given = (what, v) => (v ? Promise.resolve(v) : Promise.reject(new ApiError(`${what} is not in this copy`, "missing")));
const onTheMac = async () => {
  throw new ApiError("This is on your Mac: open the portal there.", "missing");
};

/**
 * The money totals, held to what the privacy policy says of the phone: an
 * order is only ever a number here, whatever the copy's writer put in it.
 */
function totalsOnly(m) {
  if (!m) return m;
  return { ...m, needs: (m.needs || []).filter((n) => n.kind !== "order").map(({ who, words, ...n }) => n) };
}

/** The plan between two dates: an entry is in when its date or a slot's day is, as the portal's own answer has it. */
function between(cal, from, to) {
  if (!cal) return cal;
  const inside = (d) => !!d && (!from || d >= from) && (!to || d <= to);
  return { ...cal, entries: cal.entries.filter((e) => inside(e.date) || e.slots.some((s) => inside(s.day))) };
}

export const api = {
  status: () => given("The platforms' state", doc.status),
  content: () => given("Content", doc.content),
  art: () => given("The art", { designs: doc.designs || Object.fromEntries(Object.entries(doc.art || {}).map(([slug, v]) => [slug, Object.keys(v)])) }),
  sparks: (days = 7) => given("The hourly counts", doc.sparks?.[days <= 7 ? 7 : 30]),
  reception: (days = 30) => given("Reception", doc.reception?.[days]),
  /** The site's counts; null in a copy made before the Website source or with it off. */
  website: (days = 30) => Promise.resolve(doc.website?.[days] || null),
  /** The Health line as of the upload; null in a copy made before it. */
  health: () => Promise.resolve(doc.health || null),
  /** The Associates totals; null in a copy made before the Affiliate source or with it off. */
  affiliate: (days = 30) => Promise.resolve(doc.affiliate?.[days] || null),
  /** The money totals; missing from a copy made before the Money view. */
  money: () => given("Money", totalsOnly(doc.money)),
  handleOrder: onTheMac,
  calendar: (from, to) => given("The calendar", between(doc.calendar, from, to)),
  history: (platform, post) =>
    given("This post's history", doc.history?.[`${platform}:${post}`]).then((h) => ({ platform, post, days: doc.history_days, ...h })),
  /** How many comments waited on each platform when the Mac last read them; null when it never has. */
  waiting: () => doc.inbox || null,
  conversations: () => Promise.resolve(doc.people?.divoom?.threads ?? null),
  account: () =>
    given(
      "The account",
      doc.account && {
        platforms: Object.fromEntries(
          Object.entries(doc.account).map(([p, v]) => [p, doc.people?.[p] ? { ...v, unanswered: doc.people[p].unanswered || [] } : v]),
        ),
      },
    ),

  inboxRead: () => false,
  inbox: onTheMac,
  playlists: onTheMac,
  refreshPlaylists: onTheMac,
  /** A post's thread as the Mac last read it, when the copy carries people (phone_people). */
  thread: (platform, post) => (doc.people?.[platform] ? Promise.resolve({ platform, post, thread: doc.people[platform].threads?.[post] || null }) : onTheMac()),
  readThread: onTheMac,
  /**
   * Who follows and comments, in the shape of the portal's /api/people, when
   * the copy carries them. The watcher's follow-backs are left out on
   * purpose: they stay on the Mac, and the People view says so.
   */
  people: () =>
    doc.people
      ? Promise.resolve({
          platforms: Object.entries(doc.people).map(([platform, v]) => ({ platform, followers: v.followers || undefined, following: v.following || undefined, comments: v.comments, people: v.people || [] })),
          watcher: false,
        })
      : onTheMac(),
  refreshPeople: onTheMac,
  snapshot: onTheMac,
  link: onTheMac,
  linkSuggested: onTheMac,
  replyPreview: onTheMac,
  replySend: onTheMac,
};
