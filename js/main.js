import { APP, STAND, DEFAULT_PICKUP, PLACES, fareFor } from "./data.js";
import { get, update, subscribe, reset, queue, isBlocked, now, TAB_ID } from "./store.js";
import { route, search, along, gmapsLink, haversineKm } from "./geo.js";
import { createMap } from "./map.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const rupee = (n) => "₹" + Math.round(n).toLocaleString("en-IN");
document.querySelectorAll(".app-name").forEach((e) => (e.textContent = APP.name));
document.title = APP.name + " · driver-owned auto booking";

/* ---------------- small UI helpers ---------------- */
function modal(title, html) {
  $("mTitle").textContent = title;
  $("mBody").innerHTML = html;
  $("modal").hidden = false;
  $("mClose").focus();
}
$("mClose").addEventListener("click", () => ($("modal").hidden = true));
$("modal").addEventListener("click", (e) => { if (e.target.id === "modal") $("modal").hidden = true; });
addEventListener("keydown", (e) => { if (e.key === "Escape") $("modal").hidden = true; });
let toastT;
function toast(msg) {
  const t = $("toast");
  t.textContent = msg; t.classList.add("show");
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 2600);
}

/* ---------------- sound ---------------- */
let ac = null;
addEventListener("pointerdown", () => {
  try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === "suspended") ac.resume(); } catch (e) { ac = null; }
}, { passive: true });
function beep(freqs, type = "square", len = 0.26, gap = 0.34, vol = 0.22) {
  if (!ac) return;
  try {
    freqs.forEach((f, i) => {
      const o = ac.createOscillator(), g = ac.createGain(), t0 = ac.currentTime + i * gap;
      o.type = type; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + len);
      o.connect(g).connect(ac.destination); o.start(t0); o.stop(t0 + len + 0.02);
    });
  } catch (e) { /* ignore */ }
}
const horn = () => beep([440, 440], "square");
const ding = () => beep([880, 1320], "sine", 0.22, 0.18, 0.18);

/* ---------------- routing between views ---------------- */
const SCREENS = ["passenger", "driver", "committee"];
const homeOf = {};
SCREENS.forEach((k) => (homeOf[k] = document.querySelector(`[data-screen="${k}"]`)));
let current = "";
function show(routeName) {
  const r = ["home", "passenger", "driver", "committee", "demo"].includes(routeName) ? routeName : "home";
  current = r;
  document.querySelectorAll(".view").forEach((v) => (v.hidden = v.id !== r));
  document.querySelectorAll(".nav a").forEach((a) => a.setAttribute("aria-current", a.dataset.route === r ? "page" : "false"));
  if (r === "demo") SCREENS.forEach((k) => $("demoGrid").appendChild(homeOf[k]));
  else SCREENS.forEach((k) => { const sec = $(k); if (homeOf[k].parentElement !== sec) sec.appendChild(homeOf[k]); });
  if (r === "home") initHero();
  if (r === "passenger" || r === "demo") { pMap?.invalidate(); initRide3D(); }
  if (r === "driver" || r === "demo") { dMap?.invalidate(); initDriver3D(); }
  scrollTo(0, 0);
  render();
}
addEventListener("hashchange", () => show(location.hash.slice(1)));
const passengerVisible = () => current === "passenger" || current === "demo";
const driverVisible = () => current === "driver" || current === "demo";

/* ---------------- 3D (loaded lazily so the page never waits for it) ---------------- */
let make3D = null;
const load3D = () => (make3D ||= import("./auto3d.js").then((m) => m.createAuto3D).catch((e) => { console.warn("3D off", e); return null; }));
let hero = null, ride3D = null, drv3D = null;
async function initHero() {
  if (hero) return;
  const f = await load3D(); if (!f) return;
  hero = f($("heroCanvas"), { sticker: "Ganapathi", plate: "KL-53 A 1021", angle: -0.7 });
}
async function initRide3D() {
  if (ride3D) return;
  const f = await load3D(); if (!f) return;
  ride3D = f($("rideCanvas"), { sticker: "Auto Koottam", plate: "KL-53", fov: 30, angle: -0.9 });
  render();
}
async function initDriver3D() {
  if (drv3D) return;
  const f = await load3D(); if (!f) return;
  const d = get().drivers[get().signedIn] || get().drivers[0];
  drv3D = f($("drvCanvas"), { sticker: d.sticker, plate: d.auto, fov: 30, spin: true, angle: -0.5 });
  lastSigned = -1; render();
}

/* ================= PASSENGER ================= */
const P = { pick: { ...DEFAULT_PICKUP }, drop: null, plan: null, planId: 0, tap: "drop", booking: false, rated: 0, reported: false };

$("pSheet").innerHTML = `
  <div id="pSearch" class="block">
    <label for="dest" class="lbl">Where to? · എവിടേക്ക്?</label>
    <div class="search">
      <input id="dest" autocomplete="off" placeholder="Search a place near Perinthalmanna">
      <button class="btn kb mic" id="voice" aria-label="Book by Malayalam voice">
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-2.1A7 7 0 0 0 19 12h-2Z"/></svg>
      </button>
    </div>
    <ul id="results" class="results" hidden></ul>
    <div class="chips" id="chips">${PLACES.filter((p) => p.id !== "stn").map((p) => `<button class="chip" data-place="${p.id}">${esc(p.n)}</button>`).join("")}</div>
    <p class="small" id="voiceMsg"></p>
    <p class="small">Pickup: <b id="pickLbl"></b> · <button class="link" id="favBtn">My Driver: none</button></p>
  </div>
  <div id="pFare" class="block" hidden></div>
  <div id="pRide" class="block" hidden>
    <p class="status" id="pStatus"></p>
    <div class="ride3d"><canvas id="rideCanvas" aria-label="3D view of your driver's auto"></canvas><span class="hint">Drag to turn</span></div>
    <div id="pRideInfo"></div>
  </div>
  <div class="channels" aria-label="Other ways to book">
    <button class="btn gb" data-ch="wa">WhatsApp booking</button>
    <button class="btn gb" data-ch="mc">Missed call</button>
    <button class="btn gb" data-ch="qr">Stand QR</button>
  </div>`;

const pMap = createMap($("pMap"), {
  onTap: (p) => {
    if (get().ride) return;
    if (P.tap === "pickup") { P.pick = { ...p, label: "Point on map" }; toast("Pickup set"); }
    else { P.drop = { ...p, n: "Point on map", label: "Point on map" }; $("dest").value = "Point on map"; }
    plan();
  },
});

$("tapMode").addEventListener("click", () => {
  P.tap = P.tap === "drop" ? "pickup" : "drop";
  $("tapMode").textContent = "Tap map: " + P.tap;
  $("tapMode").setAttribute("aria-pressed", P.tap === "pickup");
});
$("locBtn").addEventListener("click", () => {
  if (!navigator.geolocation) return toast("Location is not available in this browser");
  $("locBtn").textContent = "Finding you…";
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      $("locBtn").textContent = "Use my location";
      P.pick = { lat: pos.coords.latitude, lng: pos.coords.longitude, label: "Your location" };
      pMap?.setMe(P.pick);
      if (haversineKm(P.pick, STAND) > 25) toast("You are far from the demo stand. The auto will come from Angadipuram.");
      plan();
    },
    () => { $("locBtn").textContent = "Use my location"; toast("Location permission was refused"); },
    { enableHighAccuracy: true, timeout: 10000 }
  );
});

function setDrop(p) {
  P.drop = { lat: p.lat, lng: p.lng, n: p.n, ml: p.ml || "", label: p.n };
  $("dest").value = p.n;
  $("results").hidden = true;
  plan();
}
$("chips").addEventListener("click", (e) => {
  const b = e.target.closest("[data-place]"); if (!b) return;
  setDrop(PLACES.find((p) => p.id === b.dataset.place));
});

let sT = 0, lastResults = [];
$("dest").addEventListener("input", () => {
  const q = $("dest").value.trim();
  clearTimeout(sT);
  const local = PLACES.filter((p) => (p.n + " " + p.ml + " " + p.keys.join(" ")).toLowerCase().includes(q.toLowerCase()));
  if (q.length < 2) { $("results").hidden = true; return; }
  showResults(local.map((p) => ({ ...p, local: true })));
  sT = setTimeout(async () => {
    const r = await search(q);
    if ($("dest").value.trim() !== q) return;
    showResults([...local.map((p) => ({ ...p, local: true })), ...r]);
  }, 450);
});
function showResults(list) {
  lastResults = list.slice(0, 8);
  $("results").innerHTML = lastResults.length
    ? lastResults.map((r, i) => `<li><button data-r="${i}"><b>${esc(r.n)}</b>${r.ml ? `<span>${esc(r.ml)}</span>` : r.full ? `<span>${esc(r.full)}</span>` : ""}</button></li>`).join("")
    : `<li class="small pad">No places found yet…</li>`;
  $("results").hidden = false;
}
$("results").addEventListener("click", (e) => { const b = e.target.closest("[data-r]"); if (b) setDrop(lastResults[+b.dataset.r]); });

async function plan() {
  pMap?.setPick(P.pick);
  pMap?.setDrop(P.drop);
  $("pickLbl").textContent = P.pick.label;
  if (!P.drop) { P.plan = null; renderFare(); return; }
  const id = ++P.planId;
  P.plan = { loading: true };
  renderFare();
  const r = await route(P.pick, P.drop);
  if (id !== P.planId) return;
  P.plan = { ...r, fare: fareFor(r.km) };
  pMap?.setRoutes(null, r.path);
  pMap?.fit([P.pick, P.drop], "plan" + id);
  renderFare();
}

function renderFare() {
  const box = $("pFare");
  if (get().ride || get().lastRide || !P.drop) { box.hidden = true; return; }
  box.hidden = false;
  if (!P.plan || P.plan.loading) { box.innerHTML = `<p class="status">Finding the road route…</p>`; return; }
  const q = queue();
  box.innerHTML = `
    <div class="fare">
      <div><span class="lbl">Govt meter fare · shown before ride</span><div class="price">${rupee(P.plan.fare)}</div>
        <span class="small">${P.plan.km.toFixed(1)} km · about ${P.plan.min} min${P.plan.real ? "" : " (straight-line estimate)"}</span></div>
      <div class="badges"><span class="pill">No surge</span><span class="pill g">0% commission</span><span class="pill k">Driver gets ${rupee(P.plan.fare)}</span></div>
    </div>
    <p class="small">${q.length} autos waiting at ${esc(APP.standName)}. The first in the queue gets your ride.</p>
    <button class="btn yb wide big" id="bookBtn" ${q.length ? "" : "disabled"}>${q.length ? "Book auto" : "No auto free right now"}</button>`;
}
$("pFare").addEventListener("click", async (e) => {
  if (e.target.id !== "bookBtn" || P.booking) return;
  P.booking = true;
  e.target.disabled = true; e.target.textContent = "Booking…";
  const toPick = await route(STAND, P.pick);
  P.booking = false;
  const s = get();
  if (s.ride) return;
  update((st) => {
    st.ride = {
      id: Date.now(), owner: TAB_ID,
      pick: P.pick, drop: { lat: P.drop.lat, lng: P.drop.lng, label: P.drop.n },
      km: P.plan.km, min: P.plan.min, fare: P.plan.fare,
      pathPick: toPick.path, pathTrip: P.plan.path, pickMin: toPick.min,
      stage: "offer", offer: null, skipped: [], t: {}, driverId: null, payBy: "",
    };
    st.lastRide = null;
    offerNext(st);
  });
  P.rated = 0; P.reported = false;
});

function offerNext(st) {
  const r = st.ride; if (!r) return;
  let q = queue(st).filter((d) => !r.skipped.includes(d.id));
  if (st.fav != null) { const f = q.find((d) => d.id === st.fav); if (f) q = [f, ...q.filter((d) => d !== f)]; }
  if (!q.length) { r.stage = "none"; r.offer = null; return; }
  r.offer = { driverId: q[0].id, until: now() + APP.offerSeconds * 1000, pos: queue(st).indexOf(q[0]) + 1 };
  r.stage = "offer";
}

$("favBtn").addEventListener("click", () => {
  const s = get();
  modal("My Driver", s.fav == null
    ? "<p>After a ride, tap <b>Save as My Driver</b>. Next time your request goes to that driver first, if they are free at the stand.</p>"
    : `<p><b>${esc(s.drivers[s.fav].name)}</b> is your favourite driver. Requests go to them first when they are free at the stand.</p><button class="btn gb wide" id="clearFav">Remove</button>`);
});
$("mBody").addEventListener("click", (e) => {
  if (e.target.id === "clearFav") { update((st) => { st.fav = null; }); $("modal").hidden = true; }
});

document.querySelectorAll("[data-ch]").forEach((b) => b.addEventListener("click", () => {
  const t = {
    wa: ["WhatsApp booking", "<p>Send <b>“auto railway station”</b> to the stand's WhatsApp number. The bot replies with the fare and the driver's name. No app needed.</p>"],
    mc: ["Missed call booking", "<p>Give a missed call to the stand number. The first driver in the queue calls back and comes. Works on any keypad phone.</p>"],
    qr: ["Stand QR page", "<p>Scan the QR board at the stand. This booking page opens in the browser: pick a place, see the fare, book. No install.</p>"],
  }[b.dataset.ch];
  modal(t[0], t[1]);
}));

// Malayalam voice booking (works in Chrome on Android and desktop)
$("voice").addEventListener("click", () => {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const match = (txt) => {
    const t = txt.toLowerCase();
    return PLACES.find((p) => p.keys.some((k) => t.includes(k.toLowerCase())));
  };
  if (!SR) {
    $("voiceMsg").textContent = "Voice is not supported in this browser. Demo: “റെയിൽവേ സ്റ്റേഷനിലേക്ക്…” would book the station.";
    return;
  }
  const rec = new SR();
  rec.lang = "ml-IN"; rec.interimResults = false; rec.maxAlternatives = 3;
  $("voiceMsg").textContent = "Listening… say a place in Malayalam, e.g. “പെരിന്തൽമണ്ണ ടൗൺ”";
  $("voice").classList.add("live");
  rec.onresult = (e) => {
    const alts = Array.from(e.results[0]).map((a) => a.transcript);
    const hit = alts.map(match).find(Boolean);
    $("voiceMsg").textContent = `Heard: “${alts[0]}”` + (hit ? ` · ${hit.n}` : " · place not in the list, try typing it");
    if (hit) setDrop(hit);
  };
  rec.onerror = (e) => { $("voiceMsg").textContent = e.error === "not-allowed" ? "Microphone permission was refused." : "Could not hear clearly. Try again."; };
  rec.onend = () => $("voice").classList.remove("live");
  try { rec.start(); } catch (err) { $("voice").classList.remove("live"); }
});

function renderPassenger(s) {
  const r = s.ride, last = s.lastRide;
  const active = r || last;
  $("pSearch").hidden = !!active;
  $("pRide").hidden = !active;
  $("favBtn").textContent = "My Driver: " + (s.fav != null ? s.drivers[s.fav].name : "none");
  renderFare();
  pMap?.setQueue(queue(s).length);
  if (!active) { pMap?.setMover(null); ride3D?.drive(false); return; }
  const rr = r || last, d = rr.driverId != null ? s.drivers[rr.driverId] : null;
  pMap?.setPick(rr.pick); pMap?.setDrop(rr.drop);
  pMap?.setRoutes(["coming", "arrived"].includes(rr.stage) ? rr.pathPick : null, rr.pathTrip);
  pMap?.fit([STAND, rr.pick, rr.drop], "ride" + rr.id);
  const st = {
    offer: rr.offer ? `Request sent to #${rr.offer.pos} in the stand queue: ${s.drivers[rr.offer.driverId].name}…` : "Finding an auto…",
    none: "No free auto right now. Please try again in a minute.",
    coming: `${d?.name} is coming from the stand · about ${rr.pickMin} min`,
    arrived: `${d?.name} has arrived. Beep beep!`,
    trip: `On the way to ${rr.drop.label}`,
    reached: `Reached ${rr.drop.label}. Pay ${d?.name} directly.`,
    paid: `Paid ${rupee(rr.fare)} by ${rr.payBy}. Full amount to ${d?.name}.`,
  }[rr.stage] || "";
  $("pStatus").textContent = st;
  if (d) ride3D?.setSticker(d.sticker, d.auto);
  ride3D?.drive(rr.stage === "coming" || rr.stage === "trip");
  $("pRideInfo").innerHTML = `
    ${d ? `<div class="driver-row">
      <div class="av">${esc(d.name[0])}</div>
      <div class="grow"><b>${esc(d.name)}</b><span class="small">${esc(d.auto)} · sticker “${esc(d.sticker)}”</span></div>
      <button class="btn sm gb" data-p="fav">${s.fav === d.id ? "My Driver ✓" : "Save as My Driver"}</button>
    </div>` : ""}
    <div class="fare-mini"><span>${rupee(rr.fare)}</span><span class="small">${rr.km.toFixed(1)} km · 0% commission</span></div>
    ${rr.stage === "reached" ? `<div class="row"><button class="btn yb grow big" data-pay="UPI">Pay ${rupee(rr.fare)} by UPI</button><button class="btn gb grow big" data-pay="Cash">Cash</button></div>` : ""}
    ${rr.stage === "paid" ? `
      <p class="lbl">Rate your ride</p>
      <div class="stars">${[1, 2, 3, 4, 5].map((n) => `<button class="star${P.rated >= n ? " on" : ""}" data-star="${n}" aria-label="${n} stars">★</button>`).join("")}</div>
      <button class="btn gb wide" data-p="report" ${P.reported ? "disabled" : ""}>${P.reported ? "Sent to stand committee" : "Report refusal or overcharge"}</button>
      <button class="btn yb wide big" data-p="again">Book another ride</button>` : ""}
    ${["offer", "coming", "none"].includes(rr.stage) ? `<button class="btn gb wide" data-p="cancel">Cancel</button>` : ""}
    ${["coming", "arrived", "trip"].includes(rr.stage) ? `<button class="btn sos wide" data-p="sos">SOS · alert stand committee</button>` : ""}`;
}
$("pRideInfo").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  const s = get(), r = s.ride || s.lastRide;
  if (b.dataset.pay) {
    update((st) => {
      const rr = st.ride; if (!rr || rr.stage !== "reached") return false;
      const d = st.drivers[rr.driverId];
      rr.stage = "paid"; rr.payBy = b.dataset.pay;
      d.earn += rr.fare; d.rides += 1; st.ridesToday += 1;
      st.log.unshift({ at: now(), who: d.name, to: rr.drop.label, fare: rr.fare, by: rr.payBy });
      st.log = st.log.slice(0, 20);
    });
  } else if (b.dataset.star) { P.rated = +b.dataset.star; render(); toast("Thanks for rating " + P.rated + "★"); }
  else if (b.dataset.p === "fav" && r?.driverId != null) update((st) => { st.fav = r.driverId; });
  else if (b.dataset.p === "report" && r) {
    P.reported = true;
    update((st) => { st.comps.unshift({ id: now(), who: st.drivers[r.driverId].name, txt: `Passenger report after ride to ${r.drop.label}`, done: "" }); });
  } else if (b.dataset.p === "again") { finishRide(); P.drop = null; P.plan = null; $("dest").value = ""; plan(); }
  else if (b.dataset.p === "cancel") update((st) => { if (st.ride?.driverId != null) st.drivers[st.ride.driverId].busy = false; st.ride = null; });
  else if (b.dataset.p === "sos") modal("SOS sent (demo)", `<p>The stand committee gets your live location, the driver's name and auto number.</p><p>Emergency number: <b>112</b> · <a href="tel:112">Call 112</a></p>`);
});

function finishRide() {
  update((st) => {
    const r = st.ride;
    if (r && r.driverId != null) { const d = st.drivers[r.driverId]; d.busy = false; d.arr = st.tick++; }
    if (r && r.stage === "paid") st.lastRide = null;
    st.ride = null;
    if (!r) st.lastRide = null;
  });
}

/* ================= DRIVER ================= */
$("dSheet").innerHTML = `
  <label class="lbl" for="who">Signed in as</label>
  <select id="who"></select>
  <div class="duty block row">
    <div class="grow"><b class="h">Duty</b><span class="small">ഡ്യൂട്ടി ഓൺ / ഓഫ്</span></div>
    <button class="switch" id="duty" role="switch" aria-checked="true"><span></span></button>
  </div>
  <div class="drv-top">
    <div class="block qbox"><span class="lbl">Your place in the stand queue · ക്യൂ നമ്പർ</span><div class="qnum" id="qpos">#1</div><span class="small" id="qnote"></span></div>
    <div class="drv3d"><canvas id="drvCanvas" aria-label="3D view of your auto"></canvas></div>
  </div>
  <div id="dDyn"></div>
  <div class="mapwrap small-map"><div id="dMap" class="map"></div></div>`;
const dMap = createMap($("dMap"));

$("who").addEventListener("change", () => update((st) => { st.signedIn = +$("who").value; }));
$("duty").addEventListener("click", () => update((st) => {
  const d = st.drivers[st.signedIn];
  if (d.busy || isBlocked(d)) return false;
  d.on = !d.on; if (d.on) d.arr = st.tick++;
}));
$("dDyn").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  const me = get().signedIn;
  if (b.dataset.d === "accept") update((st) => {
    const r = st.ride; if (!r || r.stage !== "offer" || r.offer?.driverId !== me) return false;
    r.driverId = me; r.offer = null; r.stage = "coming"; r.t.accepted = now(); st.drivers[me].busy = true;
  });
  if (b.dataset.d === "skip") update((st) => {
    const r = st.ride; if (!r || r.stage !== "offer" || r.offer?.driverId !== me) return false;
    r.skipped.push(me); offerNext(st);
  });
  if (b.dataset.d === "start") update((st) => {
    const r = st.ride; if (!r || r.stage !== "arrived" || r.driverId !== me) return false;
    r.stage = "trip"; r.t.started = now();
  });
  if (b.dataset.d === "back") update((st) => {
    const r = st.ride; if (!r || r.stage !== "paid" || r.driverId !== me) return false;
    const d = st.drivers[me]; d.busy = false; d.arr = st.tick++;
    st.lastRide = r; st.ride = null;
  });
});

let lastSigned = -1;
function renderDriver(s) {
  const d = s.drivers[s.signedIn] || s.drivers[0], q = queue(s), r = s.ride;
  const opts = s.drivers.map((x) => `<option value="${x.id}">${esc(x.name)} · ${esc(x.auto)}${isBlocked(x) ? " (blocked)" : ""}</option>`).join("");
  if ($("who").dataset.h !== opts) { $("who").innerHTML = opts; $("who").dataset.h = opts; }
  $("who").value = String(d.id);
  $("duty").setAttribute("aria-checked", d.on);
  $("duty").disabled = d.busy || isBlocked(d);
  const pos = q.findIndex((x) => x.id === d.id);
  $("qpos").classList.toggle("word", isBlocked(d) || d.busy || !d.on);
  $("qpos").textContent = isBlocked(d) ? "—" : d.busy ? "On ride" : !d.on ? "Off" : "#" + (pos + 1);
  $("qnote").textContent = isBlocked(d) ? "Blocked for 3 days by the committee" : d.busy ? "You rejoin at the end after this ride" : !d.on ? "Switch ON at the stand to join the queue" : pos === 0 ? "You get the next ride" : `${pos} auto${pos > 1 ? "s" : ""} ahead of you`;
  if (lastSigned !== d.id) { lastSigned = d.id; drv3D?.setSticker(d.sticker, d.auto); }
  const offered = r && r.stage === "offer" && r.offer?.driverId === d.id;
  const mine = r && r.driverId === d.id;
  let html = "";
  if (offered) {
    html += `<div class="block req">
      <div class="row"><b class="h grow">New ride · പുതിയ യാത്ര</b>
        <svg class="ring" viewBox="0 0 44 44" width="54" height="54" aria-hidden="true"><circle cx="22" cy="22" r="19" fill="none" stroke="var(--line)" stroke-width="5"/><circle id="ringArc" cx="22" cy="22" r="19" fill="none" stroke="#f5b800" stroke-width="5" stroke-linecap="round" stroke-dasharray="119.4" transform="rotate(-90 22 22)"/></svg>
        <b id="tmr" class="tmr">${APP.offerSeconds}</b></div>
      <p>Pickup: <b>${esc(r.pick.label)}</b><br>Drop: <b>${esc(r.drop.label)}</b><br>${r.km.toFixed(1)} km · fare <b>${rupee(r.fare)}</b>, full amount to you</p>
      <div class="row"><button class="btn yb grow huge" data-d="accept">Accept · സ്വീകരിക്കുക</button><button class="btn gb" data-d="skip">Skip</button></div>
    </div>`;
  }
  if (mine) {
    const t = {
      coming: ["Going to pickup: " + r.pick.label, "", ""],
      arrived: ["Passenger is waiting", "start", "Start ride"],
      trip: ["Driving to " + r.drop.label, "", ""],
      reached: [`Reached. Collect ${rupee(r.fare)} by cash or UPI`, "", ""],
      paid: [`Paid ${rupee(r.fare)} by ${r.payBy}. Full amount to you.`, "back", "Back at stand · rejoin queue"],
    }[r.stage] || ["", "", ""];
    const target = r.stage === "coming" || r.stage === "arrived" ? r.pick : r.drop;
    html += `<div class="block trip"><p class="status">${esc(t[0])}</p>
      ${t[1] ? `<button class="btn kb wide huge" data-d="${t[1]}">${t[2]}</button>` : `<p class="small">Waiting…</p>`}
      <a class="btn gb wide" href="${gmapsLink(target)}" target="_blank" rel="noopener">Open in Google Maps</a></div>`;
  }
  html += `<div class="block"><span class="lbl">Stand queue · everyone sees the same list</span>
    <ol class="qlist">${q.map((x) => `<li class="${x.id === d.id ? "me" : ""}"><b>${esc(x.name)}</b> <span class="small">${esc(x.auto)}</span></li>`).join("") || "<li class='small'>No one on duty</li>"}</ol></div>
    <div class="block row"><div class="grow"><span class="lbl">Today's collection · ഇന്നത്തെ വരുമാനം</span><div class="earn">${rupee(d.earn)}</div><span class="small">${d.rides} ride${d.rides === 1 ? "" : "s"}</span></div><span class="pill g">100% yours</span></div>`;
  $("dDyn").innerHTML = html;
  dMap?.setQueue(q.length);
  if (mine) {
    dMap?.setPick(r.pick); dMap?.setDrop(r.drop);
    dMap?.setRoutes(["coming", "arrived"].includes(r.stage) ? r.pathPick : null, r.pathTrip);
    dMap?.fit([STAND, r.pick, r.drop], "d" + r.id);
  } else { dMap?.setPick(null); dMap?.setDrop(null); dMap?.setRoutes(null, null); dMap?.setMover(null); dMap?.fit([STAND], "stand"); }
}

/* ================= COMMITTEE ================= */
$("cSheet").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  const a = b.dataset.c;
  if (a === "collect") update((st) => {
    if (st.collected) return false;
    st.fund += st.drivers.filter((d) => !isBlocked(d)).length * st.fee; st.collected = true;
  });
  if (a === "fee-") vote(-20);
  if (a === "fee+") vote(20);
  if (a === "warn" || a === "block") update((st) => {
    const c = st.comps.find((x) => x.id === +b.dataset.id); if (!c) return false;
    c.done = a;
    if (a === "block") { const d = st.drivers.find((x) => x.name === c.who); if (d && !d.busy) { d.blockedUntil = now() + 3 * 864e5; } }
  });
  if (a === "unblock") update((st) => { const d = st.drivers[+b.dataset.id]; d.blockedUntil = 0; d.arr = st.tick++; });
  if (a === "approve") update((st) => {
    const ap = st.apps.find((x) => x.id === +b.dataset.id); if (!ap) return false;
    if (ap.lic && ap.badge) {
      ap.st = "ok";
      st.drivers.push({ id: st.drivers.length, name: ap.name, auto: "KL-53 F " + (1000 + st.drivers.length * 7), sticker: "Puthiya Koottu", color: "#f5b800", on: true, busy: false, arr: st.tick++, earn: 0, rides: 0, blockedUntil: 0 });
    } else ap.st = "need";
  });
});
function vote(delta) {
  update((st) => {
    const voters = st.drivers.filter((d) => !isBlocked(d));
    const yes = Math.ceil(voters.length / 2) + (Math.random() < 0.5 ? 0 : 1);
    const pass = yes > voters.length / 2;
    if (pass) st.fee = Math.max(100, st.fee + delta);
    st.votes.unshift({ at: now(), txt: `${delta > 0 ? "Raise" : "Lower"} fee by ₹20: ${yes} of ${voters.length} yes · ${pass ? "passed" : "failed"}` });
    st.votes = st.votes.slice(0, 3);
  });
}
function renderCommittee(s) {
  const on = s.drivers.filter((d) => d.on && !isBlocked(d)).length;
  const blocked = s.drivers.filter(isBlocked);
  $("cSheet").innerHTML = `
    <div class="kpis">
      <div class="block"><span class="lbl">Drivers on duty</span><div class="kpi">${on}<small>/${s.drivers.length}</small></div></div>
      <div class="block"><span class="lbl">Rides today</span><div class="kpi">${s.ridesToday}</div></div>
    </div>
    <div class="block fund">
      <div class="row"><b class="h grow">Emergency fund</b><span class="pill">${rupee(s.fee)}/driver/month</span></div>
      <div class="kpi big">${rupee(s.fund)}</div>
      <p class="small">${s.collected ? "This month's fees collected. Money left after app costs goes to driver insurance and emergency help." : "Sample balance. Used for driver insurance, accidents and emergencies."}</p>
      <button class="btn gb wide" data-c="collect" ${s.collected ? "disabled" : ""}>${s.collected ? "Collected this month" : "Collect this month's fees"}</button>
    </div>
    <div class="block">
      <b class="h">Fare and fee · decided by vote</b>
      <p class="small">Fare: ₹${APP.minFare} for the first ${APP.minKm} km, then ₹${APP.perKm} per km (Kerala meter rate). Monthly fee is voted by the drivers.</p>
      <div class="row"><button class="btn gb grow" data-c="fee-">Vote: fee −₹20</button><button class="btn gb grow" data-c="fee+">Vote: fee +₹20</button></div>
      ${s.votes.map((v) => `<p class="small">${esc(v.txt)}</p>`).join("")}
    </div>
    <div class="block"><b class="h">Complaints</b>
      ${s.comps.map((c) => `<div class="item"><div class="grow"><b>${esc(c.who)}</b><span class="small">${esc(c.txt)}</span></div>
        ${c.done ? `<span class="pill ${c.done === "block" ? "r" : "g"}">${c.done === "block" ? "Blocked 3 days" : "Warned"}</span>` : `<button class="btn sm gb" data-c="warn" data-id="${c.id}">Warn</button><button class="btn sm kb" data-c="block" data-id="${c.id}">Block</button>`}</div>`).join("") || "<p class='small'>No complaints</p>"}
      ${blocked.map((d) => `<div class="item"><div class="grow"><b>${esc(d.name)}</b><span class="small">Blocked from the queue</span></div><button class="btn sm gb" data-c="unblock" data-id="${d.id}">Unblock</button></div>`).join("")}
    </div>
    <div class="block"><b class="h">New drivers · licence and badge check</b>
      ${s.apps.map((a) => `<div class="item"><div class="grow"><b>${esc(a.name)}</b><span class="small">Licence ${a.lic ? "✔" : "✘"} · Badge ${a.badge ? "✔" : "✘ missing"}</span></div>
        ${a.st === "wait" ? `<button class="btn sm yb" data-c="approve" data-id="${a.id}">Check & approve</button>` : `<span class="pill ${a.st === "ok" ? "g" : "r"}">${a.st === "ok" ? "Joined stand" : "Badge needed"}</span>`}</div>`).join("")}
    </div>
    <div class="block"><b class="h">Ride log</b>
      ${s.log.map((l) => `<div class="item"><div class="grow"><b>${esc(l.who)}</b><span class="small">to ${esc(l.to)} · ${esc(l.by)}</span></div><b>${rupee(l.fare)}</b></div>`).join("") || "<p class='small'>No rides yet today</p>"}
    </div>`;
}

/* ================= engine: timers and movement ================= */
let lastStage = "", lastOfferKey = "";
function render() {
  const s = get();
  renderPassenger(s);
  renderDriver(s);
  renderCommittee(s);
  const r = s.ride;
  const key = r ? r.id + r.stage : "";
  if (key !== lastStage) {
    if (r && r.stage === "arrived" && passengerVisible()) { horn(); pMap?.bounceMover(); ride3D?.bounce(); }
    lastStage = key;
  }
  // Presenter view shows one driver phone, so it follows whichever driver the ride is offered to.
  if (current === "demo" && r && r.stage === "offer" && r.offer && r.offer.driverId !== s.signedIn) {
    const id = r.offer.driverId;
    queueMicrotask(() => update((st) => { if (st.signedIn === id) return false; st.signedIn = id; }));
  }
  const ok = r && r.stage === "offer" ? r.id + ":" + r.offer?.driverId : "";
  if (ok && ok !== lastOfferKey && driverVisible() && r.offer.driverId === s.signedIn) ding();
  lastOfferKey = ok;
}
subscribe(render);

setInterval(() => {
  const s = get(), r = s.ride; if (!r) return;
  const t = now(), owner = r.owner === TAB_ID;
  if (r.stage === "offer" && r.offer && t > r.offer.until && (owner || t > r.offer.until + 2500)) {
    update((st) => { const x = st.ride; if (!x || x.stage !== "offer" || !x.offer || now() <= x.offer.until) return false; x.skipped.push(x.offer.driverId); offerNext(st); });
  } else if (r.stage === "coming" && t > r.t.accepted + APP.demoPickupMs && (owner || t > r.t.accepted + APP.demoPickupMs + 2500)) {
    update((st) => { if (st.ride?.stage !== "coming") return false; st.ride.stage = "arrived"; });
  } else if (r.stage === "trip" && t > r.t.started + APP.demoTripMs && (owner || t > r.t.started + APP.demoTripMs + 2500)) {
    update((st) => { if (st.ride?.stage !== "trip") return false; st.ride.stage = "reached"; });
  }
  if (r.stage === "offer" && r.offer) {
    const left = Math.max(0, Math.ceil((r.offer.until - t) / 1000));
    const el = $("tmr"); if (el) el.textContent = left;
    const arc = $("ringArc"); if (arc) arc.setAttribute("stroke-dashoffset", 119.4 * (1 - left / APP.offerSeconds));
  }
}, 250);

function moverPos(r) {
  const t = now();
  if (r.stage === "coming") return along(r.pathPick, (t - r.t.accepted) / APP.demoPickupMs);
  if (r.stage === "arrived") return along(r.pathPick, 1);
  if (r.stage === "trip") return along(r.pathTrip, (t - r.t.started) / APP.demoTripMs);
  if (r.stage === "reached" || r.stage === "paid") return along(r.pathTrip, 1);
  return null;
}
(function anim() {
  const r = get().ride;
  const p = r ? moverPos(r) : null;
  if (passengerVisible()) pMap?.setMover(p);
  if (driverVisible()) dMap?.setMover(r && r.driverId === get().signedIn ? p : null);
  requestAnimationFrame(anim);
})();

$("resetBtn").addEventListener("click", () => {
  reset();
  P.drop = null; P.plan = null; P.pick = { ...DEFAULT_PICKUP }; $("dest").value = "";
  plan(); toast("Demo reset");
});

plan();
show(location.hash.slice(1) || "home");
