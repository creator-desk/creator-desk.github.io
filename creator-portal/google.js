// Google, as far as the phone page goes there: the address it sends the
// person to sign in at, the answer Google sends back, and the copy's two files
// read from their Drive: the numbers, then the pictures. No Google script runs here; the sign-in is a plain redirect.
// `drive.file` lets the page see only files Creator portal itself made.

const SIGN_IN = "https://accounts.google.com/o/oauth2/v2/auth";
const FILES = "https://www.googleapis.com/drive/v3/files";
export const SCOPE = "https://www.googleapis.com/auth/drive.file";
export const FILE = "creator-portal.json.gz";
export const SCHEMA = "creator-portal-phone/v1";
export const PICTURES = "creator-portal-pictures.ndjson.gz";
export const PICTURES_SCHEMA = "creator-portal-phone-pictures/v1";
/** This long with nothing from Google, and the wait is over. */
export const QUIET_MS = 15e3;

/** The sign-in has ended, or Google no longer takes it. */
export class SignInEnded extends Error {}
/** This account's Drive holds no copy. */
export class NoCopy extends Error {}
/** Nothing came for QUIET_MS. */
export class Stalled extends Error {}

/** Where to sign in. quiet: come straight back, signed in or not, showing nothing. */
export function signInUrl({ clientId, redirect, state, hint, quiet = false }) {
  const q = new URLSearchParams({ client_id: clientId, redirect_uri: redirect, response_type: "token", scope: SCOPE, state });
  if (hint) q.set("login_hint", hint);
  if (quiet) q.set("prompt", "none");
  else if (!hint) q.set("prompt", "select_account");
  return `${SIGN_IN}?${q}`;
}

/** Google's answer in the address's fragment, or null when it holds none. */
export function answerIn(hash) {
  const q = new URLSearchParams(hash.replace(/^#/, ""));
  if (!q.has("state") || !(q.has("access_token") || q.has("error"))) return null;
  return {
    state: q.get("state"),
    token: q.get("access_token"),
    seconds: Number(q.get("expires_in")) || 0,
    allowed: (q.get("scope") || "").split(" ").includes(SCOPE),
    error: q.get("error"),
  };
}

/** What comes of `promise`, or Stalled when it has not come in `ms`; `stop` then ends the request. */
async function within(ms, promise, stop) {
  let timer;
  const late = new Promise((_, no) => {
    timer = setTimeout(() => {
      no(new Stalled(`Nothing has come from Google Drive for ${Math.round(ms / 1000)} seconds. The connection may be slow or lost.`));
      stop.abort();
    }, ms);
  });
  try {
    return await Promise.race([promise, late]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Ask, and hand back {body, why}: the answer's body as a stream, unpacked when
 * it is gzip, that fails when Google goes quiet; and what it failed of, since
 * a browser may say it another way to whoever reads the stream.
 */
async function get(url, token, { fetch = globalThis.fetch.bind(globalThis), quiet = QUIET_MS, onBytes = () => {} } = {}) {
  const stop = new AbortController();
  let failure = null;
  const unreached = (e) => {
    throw (failure = e instanceof Stalled ? e : new Error("Google Drive could not be reached."));
  };
  const asked = fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", signal: stop.signal });
  const r = await within(quiet, asked, stop).catch(unreached);
  if (r.status === 401) throw new SignInEnded("Your sign-in has ended.");
  if (!r.ok) {
    const why = await within(quiet, r.json(), stop).then((v) => v?.error?.message, () => null);
    throw new Error(`Google Drive answered ${r.status}${why ? `: ${why}` : ""}`);
  }
  const from = r.body.getReader();
  let got = 0;
  const next = async () => {
    const part = await within(quiet, from.read(), stop).catch(unreached);
    if (!part.done) onBytes((got += part.value.length));
    return part;
  };
  let first = await next();
  const zipped = first.value?.[0] === 0x1f; // no JSON starts with it
  const body = new ReadableStream({
    async pull(to) {
      try {
        const { done, value } = first || (await next());
        first = null;
        if (done) to.close();
        else to.enqueue(value);
      } catch (e) {
        to.error(e);
      }
    },
    cancel: () => stop.abort(),
  });
  return { body: zipped ? body.pipeThrough(new DecompressionStream("gzip")) : body, why: () => failure };
}

const media = (id) => `${FILES}/${encodeURIComponent(id)}?alt=media`;

/**
 * The newest copy in the account's own Drive: {doc, owner, pictures}, the last
 * the pictures' file ({id, size}) or null. onAmount(got, size) says how much of
 * it has come, in bytes; size is null when Drive does not say.
 */
export async function readCopy(token, { onAmount = () => {}, ...how } = {}) {
  const q = new URLSearchParams({
    q: `(name = '${FILE}' or name = '${PICTURES}') and 'me' in owners and trashed = false`,
    orderBy: "modifiedTime desc",
    pageSize: "20",
    fields: "files(id,name,size,owners(emailAddress))",
  });
  const list = await get(`${FILES}?${q}`, token, how);
  const { files = [] } = await new Response(list.body).json().catch((e) => {
    throw list.why() || e;
  });
  const named = (name) => files.find((f) => f.name === name);
  const size = (f) => Number(f.size) || null;
  const found = named(FILE);
  if (!found) throw new NoCopy("This Google account holds no copy of the portal.");
  onAmount(0, size(found));
  const file = await get(media(found.id), token, { ...how, onBytes: (n) => onAmount(n, size(found)) });
  const doc = await new Response(file.body).json().catch(() => {
    if (file.why()) throw file.why();
    return null;
  });
  if (doc?.schema !== SCHEMA) throw new Error("The copy in this Drive is not one this page reads. Reload the page; if it stays, upload it again from your Mac.");
  const pictures = named(PICTURES);
  return { doc, owner: found.owners?.[0]?.emailAddress || null, pictures: pictures ? { id: pictures.id, size: size(pictures) } : null };
}

/**
 * The copy's pictures, each handed to onPicture(key, src) as it comes: a JSON
 * object a line, the first naming the file's kind.
 */
export async function readPictures(token, { id, size }, { onPicture, onAmount = () => {}, ...how }) {
  const unread = "The pictures in this Drive are not ones this page reads.";
  const file = await get(media(id), token, { ...how, onBytes: (n) => onAmount(n, size) });
  const from = file.body.getReader();
  const words = new TextDecoder();
  let known = false;
  let rest = "";
  const take = (line) => {
    const v = JSON.parse(line);
    if (known) onPicture(v.key, v.src);
    else if (v.schema === PICTURES_SCHEMA) known = true;
    else throw new Error(unread);
  };
  try {
    for (;;) {
      const { done, value } = await from.read();
      const lines = (rest + (done ? words.decode() : words.decode(value, { stream: true }))).split("\n");
      rest = done ? "" : lines.pop();
      for (const line of lines) if (line) take(line);
      if (done) break;
    }
  } catch {
    from.cancel().catch(() => {});
    throw file.why() || new Error(unread);
  }
  if (!known) throw new Error(unread);
}
