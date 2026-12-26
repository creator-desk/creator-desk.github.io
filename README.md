# creator-desk.github.io

The web pages of four programs, served by GitHub Pages at <https://creator-desk.github.io>. App registrations at TikTok, Google and Meta name these addresses, so they do not change.

| Folder | Pages |
|---|---|
| `tiktok-cli/` | About, privacy policy and terms of use |
| `youtube-cli/` | About, privacy policy and terms of use |
| `meta-cli/` | About, and `callback`, which hands a finished sign-in to the program on the same computer |
| `creator-portal/` | The phone page of Creator portal, and its privacy policy |

Each program is unofficial: not affiliated with or endorsed by a company it works with.

- **Fixed files only.** There is no build step and no data. GitHub Pages serves `main` as it is; `.nojekyll` keeps it from changing anything, and `meta-cli/callback.html` answers at `/meta-cli/callback`.
- **Change a policy** in its page here, with a new effective date. This repository keeps the history.
- **`creator-portal/` is built, never edited here.** In Creator portal's own project, with its web client's ID, `node site/build.mjs <a new folder>` writes the whole folder. Replace the old one with it: its service worker lists the files by name and version, so a hand edit would leave phones on the old page.
- **Every page is kept out of search results** with `noindex`.
- All pages share one origin, `creator-desk.github.io`, and with it the browser's storage. Publish nothing here that should not share it with the phone page.

Questions about a page or a policy: [open an issue](https://github.com/creator-desk/creator-desk.github.io/issues). Report a security problem [privately](https://github.com/creator-desk/creator-desk.github.io/security/advisories/new).

## License

Copyright (C) 2026 Caleb Piekstra. Licensed under the GNU Affero General Public License, version 3 only (AGPL-3.0-only); see LICENSE.
