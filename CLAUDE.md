# Notes for Claude

@README.md

- Open only the file the change needs. The map in the README says which one; do not read every file.
- The UI is Hebrew and right-to-left. Keep user-facing text in Hebrew and code comments in English.
- Never reload a localhost page whose localStorage has a synced trip: it writes to the real Firebase. Clear localStorage first.
- Ask before pushing; a push goes live for the user's phone right away.

## Every release (the user asked for this to happen automatically)

1. **Keep the code organized like a professional project.** Before releasing, look at the files you touched:
   - One file per feature. A new feature gets its own file in `js/` rather than growing an unrelated one.
   - If a file passes about 250 lines or mixes two features, split it by feature, with a short header comment saying what it holds.
   - Move code only; do not change behavior while moving. Check that load order still works (see "Shared globals" in the README).
   - Remove dead code you find; keep names clear.
   - Update the file map and the "Where to make a change" table in the README so they match the code.
2. **Raise the update number.** `APP_VERSION` and `APP_DATE` in `js/version.js` (shown at the top of the app) and `CACHE` in `sw.js` always carry the same number.
3. A new file goes into `index.html` (in load order) and into `SHELL` in `sw.js`.
4. Test locally, then tell the user the update number they should see at the top after the release.
