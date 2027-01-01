# ArtistOS // REGALIA Command Center

The dependency-free, local-first ArtistOS server and browser interface. It
provides the first-party Music Maker, Visual Maker, Asset Forge, Content Gallery,
QUIL, approvals, campaign state, metrics, and manual-delivery workflows without
embedding or linking to native engine GUIs.

## Run

```bash
npm run doctor
npm test
npm start
```

Open `http://127.0.0.1:8989`. Set `ARTISTOS_WORKSPACE_ROOT` to a writable artist
workspace. Missing data and optional packs appear unavailable; they do not stop
the core.

## Website mode

See [`WEBSITE-DEPLOYMENT.md`](WEBSITE-DEPLOYMENT.md). Use HTTPS, a strong
passcode hash, a persistent writable volume, and a trusted reverse proxy. The
browser never receives passcode hashes, engine credentials, or arbitrary command
execution.

## Creative engines

- Asset Forge uses `../artistos-remotion/` when installed.
- Music Maker can call a separately installed ACE-Step REST service through its
  authenticated server-side adapter.
- Saving a project does not render, generate, approve, or publish.
- Generated candidates and visual outputs remain drafts pending artist review.

## Approval Room

Image and motion decisions are recorded through a dialog: status plus a concrete
review note. Approve, hold, and supersede require the note; pending clears an
active decision. Approval still does not publish, mint, or move files.

## Content pipeline finish line

Local stages stay `idea → creating → review → ready → posted`. Moving into
`ready` requires a complete package (hook, copy, asset, CTA, and artist
approval). **Mark posted** is a deliberate manual-delivery record: it needs live
artist approval and an explicit confirmation. ArtistOS still does not post for
you.

The same ready/posted gates apply to package edits and `PUT /api/state`, not
only the Advance button. Unchanged stages remain writable so approval can be
withdrawn on a ready package without demoting it; marking posted stays blocked
until approval returns.

## Optional Postiz handoff

Manual copy-and-post remains the default finish line. To enable the optional
Postiz adapter for ready, artist-approved packages:

```bash
ARTISTOS_ENABLE_POSTIZ=1
POSTIZ_API_KEY=your-key
# optional: POSTIZ_API_URL=https://api.postiz.com
```

Ambient `POSTIZ_API_KEY` alone does nothing. Handoff requires a selected channel,
artist approval, and an explicit confirmation. Local pipeline stages stay
`idea → creating → review → ready → posted`; adapter receipts are stored on the
package without inventing extra board columns.
