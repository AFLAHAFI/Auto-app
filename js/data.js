// App settings and sample data. Change APP.name here to rename the app everywhere.
export const APP = {
  name: "Auto Koottam",
  standName: "Angadipuram Railway Station stand",
  minFare: 30,      // Kerala auto minimum fare (₹) for the first 1.5 km
  minKm: 1.5,
  perKm: 15,        // ₹ per km after the first 1.5 km
  offerSeconds: 20, // a driver has this long to accept before the ride goes to the next in queue
  demoPickupMs: 7000, // demo speed: how long the auto takes to reach the passenger
  demoTripMs: 12000,  // demo speed: how long the ride itself takes on screen
};

// Stand location: Angadipuram railway station (10.981228 N, 76.207931 E)
export const STAND = { lat: 10.981228, lng: 76.207931, label: "Angadipuram Railway Station stand" };

// Default pickup when the passenger does not share location (a point near the stand)
export const DEFAULT_PICKUP = { lat: 10.9786, lng: 76.2112, label: "Near Angadipuram junction" };

// Quick destinations. Coordinates are approximate.
export const PLACES = [
  { id: "ptm", n: "Perinthalmanna Town", ml: "പെരിന്തൽമണ്ണ ടൗൺ", lat: 10.9765, lng: 76.2269, keys: ["perinthalmanna", "പെരിന്തൽമണ്ണ", "town", "ടൗൺ"] },
  { id: "agd", n: "Angadipuram Town", ml: "അങ്ങാടിപ്പുറം ടൗൺ", lat: 10.9800, lng: 76.1941, keys: ["angadipuram", "അങ്ങാടിപ്പുറം"] },
  { id: "tmk", n: "Thirumandhamkunnu Temple", ml: "തിരുമാന്ധാംകുന്ന് ക്ഷേത്രം", lat: 10.9822, lng: 76.1958, keys: ["temple", "ക്ഷേത്രം", "thirumandhamkunnu", "തിരുമാന്ധാംകുന്ന്"] },
  { id: "hos", n: "Perinthalmanna Hospitals", ml: "പെരിന്തൽമണ്ണ ആശുപത്രി", lat: 10.9738, lng: 76.2232, keys: ["hospital", "ആശുപത്രി", "ആസ്പത്രി"] },
  { id: "stn", n: "Angadipuram Railway Station", ml: "അങ്ങാടിപ്പുറം റെയിൽവേ സ്റ്റേഷൻ", lat: 10.981228, lng: 76.207931, keys: ["station", "railway", "സ്റ്റേഷൻ", "റെയിൽവേ"] },
  { id: "ktk", n: "Kottakkal Town", ml: "കോട്ടക്കൽ ടൗൺ", lat: 10.9990, lng: 75.9930, keys: ["kottakkal", "കോട്ടക്കൽ"] },
];

export const DRIVERS = [
  { name: "Raju", auto: "KL-53 A 1021", sticker: "Ganapathi", color: "#f5b800" },
  { name: "Shihab", auto: "KL-53 B 3310", sticker: "Ponnu", color: "#f5b800" },
  { name: "Suresh", auto: "KL-53 C 7788", sticker: "Chakkara", color: "#f5b800" },
  { name: "Faisal", auto: "KL-10 D 4521", sticker: "Kunjikili", color: "#f5b800" },
  { name: "Biju", auto: "KL-53 E 0909", sticker: "Sundari", color: "#f5b800" },
];

export function fareFor(km) {
  if (km <= APP.minKm) return APP.minFare;
  return Math.round(APP.minFare + (km - APP.minKm) * APP.perKm);
}
