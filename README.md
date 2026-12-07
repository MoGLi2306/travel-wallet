# ארנק טיולים (Travel Wallet)

A Hebrew, right-to-left travel expense app for iPhone (installable PWA). It is plain HTML, CSS and JavaScript, with no framework, no build step and no npm. GitHub Pages serves the folder exactly as it is.

Live: https://mogli2306.github.io/travel-wallet/

## Run it locally

Any static server works. Opening the file directly does not, because encryption (`crypto.subtle`) needs http(s).

```
npx serve .        # or: python -m http.server 8765
```

**Careful:** if the browser's localStorage holds a trip with sync turned on, the local copy syncs to the **real** Firebase project. Clear localStorage before testing with made-up data.

## Files

```
index.html             markup only: header, tabs, every bottom sheet; loads the files below in order
css/app.css            all styles; colors are CSS variables at the top (:root and [data-theme=dark])
config.js              Firebase project id + web API key (public by design; access is limited by rules)
sw.js                  offline cache (service worker); our own files always ask the server first, so updates arrive at once
manifest.webmanifest   install name and icons
icon*.png, icon.svg    app icons
js/
  version.js    the update number shown at the top of the app (APP_VERSION, APP_DATE)
  util.js       helpers ($, esc, dates, evalAmount) and constants: categories, payment types, currencies, countries
  state.js      the saved state S (localStorage), trip()/save(), money math: fmt, rateTo, splits (sh), balances, settlements, stats()
  photos.js     receipt photos in IndexedDB, image shrinking, receipt OCR (Tesseract, loaded on demand)
  rates.js      exchange rates download and currency <select> lists
  render.js     render(): hero, stats strip, filters, favourites, the expense feed
  stats.js      Statistics tab, category budgets, Group tab (who owes whom)
  map.js        automatic location, place names (OpenStreetMap), country/currency banner, Map tab
  form.js       add/edit expense sheet (amount, split, category, photo, tip, days)
  quickadd.js   quick-add text/voice parser ("קפה 15 דולר חצי חצי") and the currency converter
  trips.js      trip settings sheet, switching trips, merging a trip file from a friend
  segments.js   sub-trips: split a trip into parts by dates (countries, cities); the header bar that picks one; viewOf()
  menu.js       menu: CSV export/import, JSON backup/restore, install hint, trip recap image
  sync.js       cloud sync engine: Firestore REST, end-to-end encryption, push/pull, what is shared
  tripcode.js   short 8-digit trip code: create, replace, look up the trip key behind it (PBKDF2, encrypted)
  sync-ui.js    the sync sheet (turn on, invite, status) and joining a trip from a link or a pasted link
  applepay.js   Apple Pay: reading the Shortcut inbox, parsing amounts, the setup sheet, the split review sheet
  docs.js       travel documents (tickets, insurance, passport): stored only on this device in IndexedDB, PDFs drawn to images
  ui.js         theme, open/close sheets (✕, swipe down), tabs, toast, the refresh button, global click handlers
  boot.js       startup: first render, first sync, timers, service worker registration
```

### Where to make a change

| I want to change… | Open |
|---|---|
| colors, spacing, fonts | `css/app.css` |
| text or layout of a screen or sheet | `index.html` (static parts) or the render function in the file above |
| how an expense row looks | `itemHTML` in `js/render.js` |
| totals, daily budget, "left today" | `stats()` in `js/state.js` |
| who owes whom | `sh`, `balances`, `settlements` in `js/state.js` |
| categories, currencies, payment types | `js/util.js` |
| the add/edit expense form | `js/form.js` |
| quick-add phrases | `parseQuick` in `js/quickadd.js` |
| sub-trips (parts of a trip) | `js/segments.js` |
| sync, encryption, what is shared | `js/sync.js` |
| sync screen, join link | `js/sync-ui.js` |
| short trip code | `js/tripcode.js` |
| Apple Pay | `js/applepay.js` |
| travel documents | `js/docs.js` |

## How the code fits together

- **Shared globals, fixed order.** The files are classic `<script>` tags, not modules, and they share one global scope. `index.html` loads them in the order listed above. Code that runs while a file loads may only use things from the same file or an earlier one. Code inside functions and click handlers may use anything. All startup calls live in `boot.js`, which loads last.
- **State.** Everything is in one object `S`, saved to localStorage under `travel-wallet-v2`. After changing data call `save()`, then `render()`. `save()` also schedules a sync.
- **Sub-trips.** `render()` works on `viewOf(trip())`: the whole trip, or a copy limited to the chosen part (`t.viewSeg`). That copy is read only; anything that saves uses the real trip. The Group tab and debts always use the whole trip. Each part may have its own local currency and country (`localOf`, `countryOf`): the defaults for new expenses on its dates. The parts (`t.segs`) sync in the trip meta; part budgets (`t.segBudgets`) and the chosen part stay on the phone.
- **Money.** Every expense keeps its original `amount` and `cur`, plus `hv`, the value in the trip's home currency at that day's rate. Old rows are never re-converted.
- **Sync.** No Firebase SDK; `fsReq` calls the Firestore REST API. A trip lives at `trips/{path}`: `path` is a hash of the trip key, and the data is AES-GCM encrypted with a second key also derived from it (`tc`, `seal`, `unseal`). The server only ever sees encrypted data. The join link `#join=KEY` holds the key. The short trip code is a second way in: it unlocks an encrypted copy of the key (see `js/tripcode.js`). The Apple Pay Shortcut posts plain payments to `trips/{path}/inbox`; `ingestInbox` in `js/applepay.js` reads them during `pullTrip`, encrypts them as expenses, then deletes them from the inbox. Each phone takes only its own payments (field `by`).
- **What is shared.** Only rows that involve another person sync: a split, a payment for someone, a transfer (`isShared` in `js/sync.js`). A row that is mine alone stays on this phone; `pushTrip` writes a delete in its place, so it also disappears from the cloud if it was shared before. Budget, budget mode and category budgets are per person and do not sync.

## Releasing

1. Raise `APP_VERSION` and `APP_DATE` in `js/version.js`. The app shows them at the top, so the user can see which update is running.
2. If you added a file, add a `<script>` tag for it in `index.html` (at the right position in the order) and add it to `SHELL` in `sw.js`.
3. Raise `CACHE` in `sw.js` to the same number (`travel-wallet-v20` becomes `v21`), or phones keep showing the old version.
4. Commit and push to `main`. GitHub Pages is live in about a minute.
