# Communion

> *"In the beginning was the Word, and the Word was with God, and the Word was God."* — John 1:1 (KJV)

**Communion** is a Bible app for reading and studying the Word on your own: Scripture set like a book, the Hebrew and Greek a tap away, and a journal that keeps what you find.

## Core Features

### 📖 The Word
- Multiple translations, defaulting to the **King James Version (KJV)**
- Public-domain-first translation set (KJV; Reina-Valera 1909 for Spanish)
- Full UI language toggle — **English and Spanish**
- Text size, boldness and typeface, and three themes: Illuminated, Parchment and grey

### 🔎 Study mode
- The Hebrew and Greek behind each word, with Strong's, Brown-Driver-Briggs and Abbott-Smith
- A concordance, cross-references, maps in context, and translations compared verse by verse
- Matthew Henry on every chapter, and Spurgeon's Treasury of David on the Psalms

### 🗺️ Maps
- An atlas of its own in the nav bar: 22 journeys drawn whole, from Abraham's to Paul's voyage to Rome
- Every named place searched and shown on the map, and ten eras
- Each journey played stop by stop: the leg to each stop drawn on as you watch, the road so far bold, and the verse that names the stop; its era's realms shaded, and its passages lighting where they happened
- Each era told on its map: the realms of the age shaded, its journeys drawn faint, its passages lighting where they happened, and "Play this era" stepping through its story with the ways travelled drawn on (written in `scripts/era-story.mjs`; `node scripts/build-era-story.mjs` checks every place and verse and writes `public/maps/era-story.json`, `journey-story.json` and `timeline.json`)
- A timeline of the whole Bible, from Creation to Patmos: a ribbon of the eras pinned at the top, tapped or dragged to travel through time; 74 moments down a line, each opening to what happened, its verse, its era's map at that very step, its journey, and The Word; and the chapter you are reading, placed among them

### 📚 Bookshelf
- Books to read beside Scripture, each with its contents, its pictures and a download for offline reading: Bunyan's Pilgrim's Progress (both parts) and Holy War retold in modern English, Milton's Paradise Lost in modern verse, Dante in Longfellow's translation, Sion, a novel, and the Books of Enoch, Jasher and Jubilees, and the Apocrypha
- The Book of Enoch (1 Enoch) in modern English, verse for verse after R. H. Charles's translation of 1917, under its five books, with Charles's chapter and verse numbers; written in `scripts/enoch/` and built by `node scripts/build-retold.mjs enoch`, which checks every chapter's verses against Charles's and every Bible reference against the King James text
- The Book of Jasher (Sefer haYashar, the medieval Hebrew retelling from Adam to the judges) in modern English, verse for verse after the English translation of 1840, with 759 Bible cross references, mostly to where the Bible tells the same event; written in `scripts/jasher/` and built by `node scripts/build-retold.mjs jasher`
- The Book of Jubilees (the Little Genesis: Creation to the exodus, as the angel of the presence tells it to Moses on Sinai) in modern English, verse for verse after R. H. Charles's translation of 1913, with his verse numbers read from the printed 1917 edition and 432 Bible cross references to where Genesis and Exodus tell the same event or the Torah gives the same law; written in `scripts/jubilees/` and built by `node scripts/build-retold.mjs jubilees`
- The Apocrypha: the fourteen books printed between the Testaments in the King James Bible of 1611, in modern English, verse for verse after the King James text, as one volume of fourteen books, each with its own page and its own King James chapter and verse numbers, and 1,005 Bible cross references; written in `scripts/apocrypha/` and built by `node scripts/build-retold.mjs apocrypha`

### ✨ AI (Claude, by Anthropic), turned on per reader
- Ask about a verse, from Compare
- Ask the scholars, from Commentary: seven teachers of the church, answered in their manner
- Illuminated Search: find verses by describing them

### 📓 Journal and Home
- Bookmarks, notes and collections; reading plans with reminders, including plans through the commentaries
- A wall of verses and a private prayer list
- Offline downloads of Scripture and the study tools

## Tech Stack (target)

| Layer | Choice |
|---|---|
| Framework | Next.js (App Router) on Vercel |
| Auth | Clerk |
| Data | Upstash Redis (via Vercel integration) |
| i18n | English + Spanish (UI), multi-translation Scripture |
| First deliverable | Self-contained Claude Artifact (MVP), then migrated here |

## Data Credits

- Scripture text: public-domain translations served via [getBible](https://getbible.net) (KJV, Reina Valera 1909)
- Cross-references (Study Mode): [OpenBible.info](https://www.openbible.info/labs/cross-references/) cross-reference dataset, CC-BY, keyed to KJV versification

## Project Status

🚧 **Pre-MVP.** A Claude Cowork session is producing the initial artifact MVP (reader + glass UI + language/translation toggles + auth/storage stubs). This repo holds the spec and will receive the production build-out.

See [`docs/SPEC.md`](docs/SPEC.md) for the full product and architecture specification.
