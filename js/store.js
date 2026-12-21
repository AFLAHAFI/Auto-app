// Shared app state. Saved in localStorage and synced between browser tabs on the same device,
// so Passenger can run in one tab and Driver in another.
import { DRIVERS } from "./data.js";

const KEY = "auto-koottam-state-v1";
export const TAB_ID = Math.random().toString(36).slice(2);
const channel = "BroadcastChannel" in self ? new BroadcastChannel("auto-koottam") : null;
const subs = new Set();

export function seed() {
  return {
    v: 1,
    tick: 10,
    drivers: DRIVERS.map((d, i) => ({ id: i, ...d, on: true, busy: false, arr: i, earn: 0, rides: 0, blockedUntil: 0 })),
    ride: null,      // the live ride
    lastRide: null,  // finished ride shown to the passenger for payment and rating
    fav: null,
    fee: 260,
    fund: 18400,
    collected: false,
    ridesToday: 0,
    log: [],
    comps: [{ id: 1, who: "Biju", txt: "Refused a short trip (sample)", done: "" }],
    apps: [
      { id: 1, name: "Anwar", lic: true, badge: true, st: "wait" },
      { id: 2, name: "Manoj", lic: true, badge: false, st: "wait" },
    ],
    votes: [],
    signedIn: 0,
  };
}

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && Array.isArray(s.drivers)) return s;
  } catch (e) { /* storage blocked or empty */ }
  return null;
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
}

let state = load() || seed();

export const get = () => state;
export function subscribe(fn) { subs.add(fn); return () => subs.delete(fn); }
function emit() { subs.forEach((fn) => { try { fn(state); } catch (e) { console.error(e); } }); }

// Change state through this function only.
export function update(fn) {
  const changed = fn(state);
  if (changed === false) return;
  state.v = (state.v || 0) + 1;
  save();
  if (channel) channel.postMessage(state);
  emit();
}

export function reset() {
  state = seed();
  state.v = Date.now();
  save();
  if (channel) channel.postMessage(state);
  emit();
}

function take(next) {
  if (!next || !Array.isArray(next.drivers)) return;
  if ((next.v || 0) < (state.v || 0)) return;
  state = next;
  emit();
}
if (channel) channel.onmessage = (e) => take(e.data);
addEventListener("storage", (e) => {
  if (e.key !== KEY || !e.newValue) return;
  try { take(JSON.parse(e.newValue)); } catch (err) { /* ignore */ }
});

export const now = () => Date.now();
export const isBlocked = (d) => d.blockedUntil && d.blockedUntil > now();
export const queue = (s = state) =>
  s.drivers.filter((d) => d.on && !d.busy && !isBlocked(d)).sort((a, b) => a.arr - b.arr);
