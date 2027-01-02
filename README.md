# Corner Stacks

A walkable 3D bookstore for Joel Brenneman's reading. It is for browsing only: no ebook reader, no checkout, and no accounts.

The shop is a static site. It builds to `dist/` and is published at https://jumpman65ds.github.io/bookstore/.

## What you can do

- Walk one open room. Each year has its own wall of face-out covers, with a large header sign. The default view puts 2024 and 2025 on the far wall, 2023 on the left, 2026 on the right, and Before 2023 on the near wall.
- Currently reading and the named 2027 reads sit on a table in the middle of the room. To Read is a side nook. Year unknown is a smaller section off the other side.
- On a computer, walk with WASD and the mouse. On a phone or tablet, use the left stick and drag to look.
- Open a book by walking up to it and clicking, pressing E, or tapping it. The panel beside it lists the title, author, series, year or section, rating, genre or tags, page count, and notes.
- Switch the walls to author, series, genre, or rating. Those sorts list each book once, even if it was read in more than one year.
- Search by title, author, series, tag, or genre.

## Catalog

The shelves come from the LibraryThing export in `data/librarything/` and the year lists in `data/years/`. The year lists decide which year section a reading belongs to. A book read in more than one year gets a separate copy on each of those year walls.

Rebuild the catalog and fetch any missing covers:

```sh
npm install
npm run data
npm run dev
```

`npm run data` looks up a cover by the export ISBN first, using Open Library and then Google Books. If that ISBN has no cover, it falls back to an English-edition search. A pin in `data/cover-overrides.json` wins over both. Results are cached in `data/cover-cache.json` and `public/covers/`. Books with no usable cover get a generated cover with the title and author.

`npm run build` rebuilds the catalog from the cache without calling Open Library, then writes the static site to `dist/`.

## Local commands

```sh
npm install
npm run data      # import the export, match the year lists, fetch missing covers
npm run dev       # local preview at http://127.0.0.1:5173/bookstore/
npm test          # importer and year-list checks
npm run build     # static site in dist/
npm run preview   # serve dist/
```

## GitHub Pages

The site lives at https://jumpman65ds.github.io/bookstore/. Vite uses `base: "/bookstore/"`.

Pushes to `main` run `.github/workflows/pages.yml`. The workflow installs dependencies, checks the importer, builds the static site from the cached catalog, and deploys `dist/` to GitHub Pages.

To refresh the shelves after a new export:

1. Put the LibraryThing JSON or TSV in `data/librarything/`.
2. Update the year lists in `data/years/` if the reading years changed.
3. Run `npm run data` so new covers are cached.
4. Commit the export, year lists, `public/data/books.json`, `public/covers/`, and `data/cover-cache.json`.
5. Push to `main`.
