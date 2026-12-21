# Auto Koottam

A driver-owned auto-rickshaw booking app for Kerala towns. Prototype for the School Innovation Contest (Mala camp, Dec 2026) by Aflah, AKM HSS Kottoor.

**Live demo screens**

- `#passenger`: real map, your location, search any place, road route, govt meter fare before the ride, Malayalam voice booking, live moving auto, 3D auto with the driver's own sticker, UPI or cash, rating, report, SOS.
- `#driver`: duty switch, stand queue number, 20-second ride request (then it goes to the next driver), trip steps, Google Maps navigation, today's collection.
- `#committee`: drivers on duty, emergency fund, fee vote, complaints (warn or block), new driver licence and badge check, ride log.
- `#demo`: presenter view with all three screens side by side.

Open Passenger and Driver in two tabs of the same browser and they stay in sync. Drivers, ride speed and the fund are sample data.

## How it works

- Plain HTML, CSS and JavaScript modules. No build step.
- Map: Leaflet with OpenStreetMap / CARTO tiles. Routes: OSRM public server. Place search: Nominatim. These need the internet.
- 3D auto: three.js, built from simple shapes in `js/auto3d.js`.
- Fare: ₹30 for the first 1.5 km, then ₹15 per km (Kerala meter rate). Change it in `js/data.js`.
- Rename the app: change `APP.name` in `js/data.js` (also update `manifest.webmanifest` and the `<title>` in `index.html`).

## Run on your laptop

```bash
python -m http.server 8000
```

Open http://localhost:8000. Location and voice need `localhost` or `https`.

## Put it online with Vercel

1. Push this folder to GitHub (see below).
2. On vercel.com: **Add New > Project**, import the `Auto-app` repo.
3. Framework preset: **Other**. Leave build command and output directory empty. Click **Deploy**.

## Push to GitHub

```bash
cd D:\ricksaw-app\auto-app
git init
git add .
git commit -m "Auto Koottam prototype"
git branch -M main
git remote add origin https://github.com/AFLAHAFI/Auto-app.git
git push -u origin main
```

## Next steps for the real app

- Real accounts and live sync between different phones (Supabase or Firebase).
- Driver phone shares real GPS while on a ride.
- WhatsApp bot, missed-call and IVR booking.
- UPI payment links.
