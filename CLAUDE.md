# Notes for Claude

@README.md

- Open only the file the change needs. The map in the README says which one; do not read every file.
- The UI is Hebrew and right-to-left. Keep user-facing text in Hebrew and code comments in English.
- Never reload a localhost page whose localStorage has a synced trip: it writes to the real Firebase. Clear localStorage first.
- When a change is done: raise `CACHE` in `sw.js`, and if a file was added, register it in `index.html` and in `SHELL`.
- Ask before pushing; a push goes live for the user's phone right away.
