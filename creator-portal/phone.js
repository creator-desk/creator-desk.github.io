// The phone page: sign in, read the copy, and hand it to the portal's own
// page. The sign-in lasts an hour and stays in this tab; signing out only
// forgets it here, since ending it at Google would also end the Mac's.

import { allArrived, arrived, use } from "./core/api.js";
import { h } from "./core/dom.js";
import { ago, isStale, when } from "./core/format.js";
import { applyTheme, skinId } from "./core/skin.js";
import { SignInEnded, NoCopy, answerIn, readCopy, readPictures, signInUrl } from "./google.js";

const TOKEN = "phone.token";
const ASKED = "phone.asked"; // the sign-in under way: its state and the address to come back to
const QUIET = "phone.quiet"; // when a sign-in that shows nothing was last tried
const HINT = "phone.account"; // the account last used, so Google need not ask which
const QUIET_AGAIN_MS = 5 * 60e3;

const clientId = document.querySelector('meta[name="google-client"]').content;
const gate = document.getElementById("gate");
const said = document.getElementById("said");
const button = document.getElementById("signin");
const amount = document.getElementById("amount");
const got = document.getElementById("got");
const sofar = document.getElementById("sofar");

const read = (store, k) => {
  try {
    return JSON.parse(store.getItem(k));
  } catch {
    return null;
  }
};
const keep = (store, k, v) => {
  try {
    if (v === null) store.removeItem(k);
    else store.setItem(k, JSON.stringify(v));
  } catch {
    /* storage is off: the sign-in lasts this page only */
  }
};

function goSignIn({ quiet = false, hint = read(localStorage, HINT) } = {}) {
  // Leaving for Google with no connection ends on the browser's error page,
  // and an app on the home screen has no way back from it.
  if (navigator.onLine === false) {
    ask("There is no connection. The copy is in your Google Drive, so this page needs one.", "Try again", () => location.reload());
    return;
  }
  const state = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
  keep(sessionStorage, ASKED, { state, hash: location.hash, quiet });
  if (quiet) keep(sessionStorage, QUIET, Date.now());
  const to = signInUrl({ clientId, redirect: new URL("./", location.href).href, state, hint, quiet });
  if (quiet) location.replace(to);
  else location.assign(to);
}

/** Say something on the sign-in page, and what its button does about it. */
function ask(words, label, act) {
  amount.hidden = true;
  said.textContent = clientId ? words : "This page is not set up: it was built without its Google client ID.";
  button.hidden = !clientId;
  button.disabled = false;
  button.textContent = label;
  button.onclick = act;
}
const askToSignIn = (words = "") => ask(words, "Sign in with Google", () => goSignIn());

/** Take Google's answer out of the address, at once. Returns {token} or {words}, or null when there is none. */
function takeAnswer() {
  const a = answerIn(location.hash);
  if (!a) return null;
  const asked = read(sessionStorage, ASKED);
  keep(sessionStorage, ASKED, null);
  const back = asked && asked.state === a.state ? asked.hash : "";
  history.replaceState(null, "", back || "#/money");
  if (!asked || asked.state !== a.state) return { words: "That sign-in was not started here. Sign in again." };
  if (a.error) return { words: asked.quiet ? "" : a.error === "access_denied" ? "You did not allow it, so there is nothing to show." : `Google did not sign you in (${a.error}).` };
  if (!a.token || !a.allowed) return { words: "Google did not give this page the copy's permission. Sign in again and allow it." };
  keep(sessionStorage, TOKEN, { token: a.token, until: Date.now() + (a.seconds - 60) * 1000 });
  return { token: a.token };
}

/** "120 of 445 KB", or "1.2 of 4.3 MB"; without the whole when Drive did not say it. */
function soFar(n, size) {
  const mb = (size || n) >= 1e6;
  const of = (v) => (mb ? (v / 1e6).toFixed(1) : String(Math.round(v / 1e3)));
  return `${of(n)}${size ? ` of ${of(size)}` : ""} ${mb ? "MB" : "KB"}`;
}

function showAmount(n, size) {
  amount.hidden = false;
  if (size) {
    got.max = size;
    got.value = Math.min(n, size);
  } else got.removeAttribute("value");
  sofar.textContent = soFar(n, size);
}

/** What the line's first button does: read the newest copy, or go on with what stopped. */
function again(label, act) {
  const b = document.getElementById("ph-again");
  b.textContent = label;
  b.onclick = act;
}
/** Tell a screen reader, once a change; the amounts are only shown. */
const announce = (words) => (document.getElementById("ph-said").textContent = words);
const newest = () => again("Get the newest", () => location.reload());

/**
 * The pictures, read after the numbers are shown. The line above the portal
 * says how much has come, and offers to go on when it stops.
 */
async function pictures(token, file) {
  const line = document.querySelector(".ph-pics");
  newest();
  document.body.classList.remove("ph-stopped");
  announce("Loading the pictures");
  line.textContent = "Loading the pictures";
  try {
    await readPictures(token, file, { onPicture: arrived, onAmount: (n, size) => (line.textContent = `Pictures: ${soFar(n, size)}`) });
    const missing = allArrived();
    line.textContent = missing ? `${missing} ${missing === 1 ? "picture" : "pictures"} not uploaded yet` : "";
    announce(line.textContent || "The pictures are loaded");
  } catch (e) {
    const ended = e instanceof SignInEnded;
    if (ended) keep(sessionStorage, TOKEN, null);
    document.body.classList.add("ph-stopped"); // the squares still empty say so
    announce(`The pictures stopped. ${e.message}`);
    line.textContent = ended ? "Your sign-in ended" : "Pictures stopped";
    if (ended) again("Sign in", () => location.reload());
    else again("Load pictures", () => pictures(token, file));
  }
}

/** The line above the portal: when the copy was made, and what can be done about it. */
function bar(doc) {
  const told = h("span", { class: "ph-when" });
  const draw = () => {
    const old = isStale(doc.made_at);
    told.className = `ph-when${old ? " ph-old" : ""}`;
    told.title = when(doc.made_at, { dateStyle: "medium", timeStyle: "short" });
    told.textContent = `Copied ${ago(doc.made_at)}${old ? ": your Mac has sent none since" : ""}`;
  };
  draw();
  setInterval(draw, 60e3);
  const out = h(
    "button",
    {
      type: "button",
      onclick: () => {
        keep(sessionStorage, TOKEN, null);
        keep(localStorage, HINT, null);
        location.reload();
      },
    },
    "Sign out",
  );
  document.body.prepend(h("div", { id: "phone-bar" }, h("div", { class: "ph-told" }, told, h("span", { class: "ph-pics" })), h("button", { id: "ph-again", type: "button" }), out, h("span", { id: "ph-said", role: "status" })));
  newest();
}

/** Keep the page's own files for when there is no connection (sw.js). */
function keepFiles() {
  navigator.serviceWorker?.register("sw.js").catch(() => {
    /* not kept: the page still opens with a connection */
  });
}

/** The phone's status bar takes the colour of the line at the top, in each look. */
function tint() {
  const bar = document.getElementById("phone-bar");
  if (!bar) return;
  const colour = getComputedStyle(bar).backgroundColor;
  for (const m of document.querySelectorAll('meta[name="theme-color"]')) m.content = colour;
}

/** Fetch the portal's own page while the copy comes, so that neither waits for the other. */
function ahead() {
  for (const href of ["./app.js", `./skins/${skinId()}/skin.js`]) document.head.append(h("link", { rel: "modulepreload", href }));
}

/** Read the copy and show it. "Try again" comes back here. */
async function openCopy(token) {
  gate.classList.add("ph-reading");
  button.hidden = true;
  said.textContent = "Reading your copy…";
  let copy;
  try {
    copy = await readCopy(token, { onAmount: showAmount });
  } catch (e) {
    if (e instanceof SignInEnded || e instanceof NoCopy) {
      keep(sessionStorage, TOKEN, null);
      gate.classList.remove("ph-reading");
    }
    if (e instanceof SignInEnded) askToSignIn(e.message);
    else if (e instanceof NoCopy) ask(e.message, "Use another Google account", () => goSignIn({ hint: null }));
    else ask(e.message, "Try again", () => openCopy(token));
    return;
  }
  keep(sessionStorage, QUIET, null);
  keep(localStorage, HINT, copy.owner);
  // A copy made before the pictures had their own file has none to wait for.
  const file = copy.doc.designs ? copy.pictures : null;
  use(copy.doc, { more: !!file });
  said.textContent = "Opening the portal…";
  // The sign-in page stays until the portal has drawn something.
  const shown = new MutationObserver(() => {
    shown.disconnect();
    gate.remove();
    bar(copy.doc);
    tint();
    new MutationObserver(tint).observe(document.documentElement, { attributes: true, attributeFilter: ["data-skin", "data-theme"] });
    if (file) pictures(token, file);
    else if (copy.doc.designs) announce((document.querySelector(".ph-pics").textContent = "Pictures not uploaded yet"));
  });
  shown.observe(document.getElementById("app"), { childList: true });
  try {
    await import("./app.js");
  } catch {
    shown.disconnect();
    ask("The page's own files did not all come.", "Try again", () => location.reload());
  }
}

async function start() {
  if (window.top !== window.self) {
    said.textContent = "Open this page on its own, not inside another.";
    return;
  }
  applyTheme();
  const back = takeAnswer();
  const kept = read(sessionStorage, TOKEN);
  const token = back ? back.token : kept && kept.until > Date.now() ? kept.token : null;
  if (!token) {
    keepFiles();
    const lately = Date.now() - (read(sessionStorage, QUIET) || 0) < QUIET_AGAIN_MS;
    if (!back && clientId && read(localStorage, HINT) && !lately) goSignIn({ quiet: true });
    else askToSignIn(back?.words);
    return;
  }
  ahead();
  await openCopy(token);
  keepFiles(); // only now, so that they do not slow the copy
}

start();
