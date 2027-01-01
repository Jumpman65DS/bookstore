# Corner Stacks

A walkable 3D bookstore for Joel Brenneman's reading. It is for browsing only: no ebook reader, no checkout, and no accounts.

The shop is a static site. It builds to `dist/` and is published at https://jumpman65ds.github.io/bookstore/.

## What you can do

- Walk the aisles on a computer with WASD and the mouse, or on a phone with the left stick and a drag to look.
- Books face out on slanted wall racks, like video boxes, so covers are readable from the aisle. Far covers use a smaller texture. Walking closer loads a sharper cover. Books with no cover art get a generated cover with the title and author.
- Open a book by walking up to it and clicking, pressing E, or tapping it. The book lifts off the shelf and turns in front of you, with the cover, spine, and page edges showing. Drag it to see the spine or back. The panel beside it lists the title, author, series, date read, rating, genre or tags, page count, and notes. Tap outside the book, use the close button, or press Esc to put it back.
- Re-shelve the store by year read, author, series, genre, or rating. Aisle signs name each section.
- Search by title, author, series, tag, or genre. Matches stay lit, and the result list walks you to the book.

## Seed data

Until a LibraryThing export is in the repo, the shelves are filled from `data/reading-log.md`. That log covers 2024–2026 and is incomplete in places. The importer records what it could not turn into a book in `data/parse-report.json`.

A LibraryThing export is the intended source of truth. When one is present, the build merges it with the reading log: export fields win, and the log fills gaps or adds titles the export does not have.

## Drop in a LibraryThing export

1. In LibraryThing, open **More → Import/Export**.
2. Export the catalog as **JSON** (best) or **tab-delimited text**. CSV saved from a spreadsheet also works.
3. Put the file in `data/librarything/`. Any `.json`, `.tsv`, `.txt`, or `.csv` file in that folder is imported. The newest files are all read; remove old exports if you do not want them merged.
4. Rebuild the catalog and covers:

```sh
npm install
npm run data
npm run dev
```

`npm run data` looks up an English cover for each book. It prefers Open Library editions marked `eng`, with US or UK publishers first, then Google Books with `printType=books&langRestrict=en`. A pin in `data/cover-overrides.json` wins over both: set an ISBN, an Open Library cover id, or a direct image URL for that book id. Results are cached in `data/cover-cache.json` and `public/covers/`, so a later rebuild does not repeat the same lookups. Books with no usable cover get a generated cover with the title and author.

To use only the LibraryThing export and ignore the reading log:

```sh
node scripts/build-library.mjs --replace
```

`npm run build` rebuilds the catalog from the cache without calling Open Library, then writes the static site to `dist/`.

## LibraryThing columns

The tab-delimited and spreadsheet exports use headings such as `Title`, `Primary Author`, `ISBN`, `ISBNs`, `Date Read`, `Date Started`, `Rating`, `Tags`, `Collections`, `Page Count`, `Publication`, `Review`, `Comment`, and `Private Comment`. Dates often arrive wrapped in brackets, as `[2024-01-20]`. The current 49-column export has no Series column; series is read when a JSON export includes it, and the reading log can fill series for titles it already knows.

JSON exports are an object keyed by book id. Fields include `title`, `primaryauthor`, `isbn`, `dateread`, `datestarted`, `rating`, `tags`, `collections`, `pages`, `review`, `comment`, `genre`, and sometimes `series`.

Wishlist-only rows are left off the shelves. Owned books, finished reads, and books marked currently reading are kept.

## Local commands

```sh
npm install
npm run data      # parse sources, merge, fetch any missing covers
npm run dev       # local preview at http://127.0.0.1:5173/bookstore/
npm test          # importer and reading-log checks
npm run build     # static site in dist/
npm run preview   # serve dist/
```

## GitHub Pages

The site lives at https://jumpman65ds.github.io/bookstore/. Vite uses `base: "/bookstore/"`, and the shop loads `books.json` and covers with paths relative to that folder.

Pushes to `main` run `.github/workflows/pages.yml`. The workflow installs dependencies, checks the importer, builds the static site from the cached catalog, and deploys `dist/` to GitHub Pages.

Pages is published from **Settings → Pages → Build and deployment → Source → GitHub Actions**. A push to `main` rebuilds and redeploys the shop.

To refresh the shelves after a new export:

1. Put the LibraryThing file in `data/librarything/`.
2. Run `npm run data` so new covers are cached.
3. Commit `public/data/books.json`, `public/covers/`, `data/cover-cache.json`, and the export.
4. Push to `main`.

## Controls

| | Computer | Phone |
| --- | --- | --- |
| Walk | WASD or arrow keys | Left stick |
| Look | Mouse, after clicking the shop | Drag on the right side |
| Open a book | Click, or E while looking at it | Tap the book, or Open book |
| Turn a held book | Drag the book | Drag the book |
| Search | Search box, or `/` | Search box |
| Put the book back | Esc, the close button, or a tap outside the book | Close button, or a tap outside the book |

## Notes on the reading log

The 2024 section says 126 books were finished, but it only names series highlights and a few authors. Those unnamed titles are not invented. The 2025 and 2026 lists give years, and only a few finish dates, ratings, or page counts. See `data/parse-report.json` after a data build.
