<img src="public/arcade/brand/icon-192.png" alt="" width="96">

# ATLAS ARCADE

A full-screen launcher for the games on your Windows PC. Use it from the couch with a controller, or with a keyboard, mouse or touch.

It brings these together in one place:

- **Steam and Xbox** games you have installed
- **PS5** games through PS Remote Play
- **Switch, Wii U, PS1, PS2 and PS3** games through emulators you install yourself
- A combined **Store** view for Steam, PlayStation and Xbox

You can search every game at once (press `/`), keep favorites, hide or rename games, see what can't start and why, and pick up what you played last. Your profile follows your Steam profile, with recent activity read from Steam's files on your PC. The Store shows live deals and new releases, searches all of Steam, and has a wishlist.

This is an early project. It runs on Windows only and expects some setup.

## Run it

You need [Node.js](https://nodejs.org) 20 or newer.

```powershell
npm install
Copy-Item .env.example .env.local
npm run dev
```

Set your own folders in `.env.local`, then open http://localhost:3010. To use it like an app, choose **Install** in Edge or Chrome's address bar.

## What isn't included

- **Games, BIOS files, firmware and keys.** Use only ones you dumped from consoles and games you own.
- **Console music, sounds, logos and box art.** They belong to their owners. Arcade works without them: missing sounds are silent and missing art uses a plain tile. Your own files can go in `public/arcade`, which Git ignores.
- **PlayStation Network credentials.** PSN features stay off until you set `PSN_CLIENT_ID` and `PSN_CLIENT_BASIC`. They use an unofficial API that can change at any time.

## Safety

Arcade can start programs and put your PC to sleep, so it only answers requests from the same computer. Don't put it on the internet. Your PSN sign-in is stored in `.psn.json`, and your favorites, wishlist, hidden games and play history in `.arcade-library.json`, and a copy of your public Steam profile in `.arcade-profile.json`. They stay on your PC and Git ignores them.

## How changes are made

Each change gets its own branch, named `feature/...` or `fix/...`, and is merged into `main`. The branches are kept so each change can be read on its own.

## Credits

See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

ATLAS ARCADE is not affiliated with Sony, Microsoft, Nintendo, Valve or any emulator project. Their names and trademarks belong to them.

## Tests

```
npm test            # controller reading, game sizes, and the routes that start programs
npx playwright install chromium
npm run test:e2e    # drives Arcade in a browser: sidebar, keyboard, controller, menus
```

Neither needs games, accounts or emulators, and neither starts a game or touches the PC's
power: the route tests only send requests Arcade must refuse. Both run on every push.
