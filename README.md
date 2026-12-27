# Ghost Launcher

[![Buy Me a Coffee](https://img.shields.io/badge/Buy_Me_a_Coffee-Support_this_project-8466FF?style=for-the-badge&logo=buymeacoffee&logoColor=white)](https://buymeacoffee.com/theghostonline) [![Ko-fi](https://img.shields.io/badge/Ko--fi-8466FF?style=for-the-badge&logo=kofi&logoColor=white)](https://ko-fi.com/theghostonline) [![Discord](https://img.shields.io/badge/Discord-%23ghost--launcher-8466FF?style=for-the-badge&logo=discord&logoColor=white)](https://discord.gg/U9zkVYfJMN)

A homebrew store for your PS5. Every theghostonline app, plus homebrew from other
developers, installed from the console and kept up to date.

![Discover](docs/discover.jpg)

![Browse](docs/browse.jpg)

## What's in it

- Ghost VR, PS5VR, Ghost Play, Ghost Stream, Nuvio PS5 and LZ4 Compression
- The HITMAN 3, 007 First Light and Gran Turismo 7 online servers, app and payloads together
- Community apps from other developers, straight from their GitHub releases
- Browse by section (Emulators, Games & ports, Media, Tools, Payloads, PS VR2, Online,
  Developer), and Search from anywhere with Options
- Install, update, pick an older version, roll back and remove, with a download queue
- Keep any app updated on its own, or all of them
- Apps that don't run on your firmware are greyed out with the reason
- Payloads go into Payload Manager, and the ones that need it start with the console
- Every download is checked against the SHA-256 in a signed catalog
- Open an app straight from the launcher
- It updates itself

## Add your app

Made PS5 homebrew? Send it in at
[theghostonline.dev/launcher/submit](https://theghostonline.dev/launcher/submit/). You
give the GitHub repo, the launcher checks your latest release, and once it's listed,
every new release you publish reaches players on its own. Files download from your
GitHub release, never a copy.

A `ghost-launcher.json` in your repo lets you edit your own listing. The form shows the
format.

## Requirements

A jailbroken PS5 with ShadowMount+ for the home screen tiles (1.7 or newer so Remove
takes the tile away too), and Payload Manager for the apps that come with a payload.
Tested on 13.60. A new app needs about 2.1 GB free on the console's own storage the
first time it starts.

## Install

1. Download `Ghost-Launcher-PPSA99490.zip` from the
   [latest release](https://github.com/theghostonline1/Ghost-Launcher/releases/latest).
2. Unzip it and copy the `PPSA99490` folder to `/data/homebrew/` on the console.
   ShadowMount+ puts it on your home screen.
3. Open it.

## Using it

Left and right turn the deck. Cross opens the card in the middle, Square installs,
updates or opens it, Triangle shows your downloads. L1 and R1 move between Discover,
Browse, Library and Settings. Options opens Search.

A new app gets its home screen tile once Ghost Launcher is closed, because ShadowMount+
only looks for new apps while nothing's running. Open does that for you: Ghost
Launcher closes, and the app opens as soon as its tile is there.

Apps you installed by hand show up as installed, and their updates go where they
already are. Library has everything on your console and an Update all button. If an
app from somewhere else already uses a title ID, its page says so and offers Replace.

Community apps are marked Community on their page, with the developer and the
licence. They're checked automatically, not reviewed line by line. Settings can hide
them.

Settings has Count my installs, on by default: the first time you install an app, the
launcher sends a random ID made on your console, the app, its version and your
firmware, so the store can show what's popular. Nothing else, and you can switch it off.

## Building

It builds on a Mac (Apple silicon). The app runs on
[PS5 React](https://github.com/half144/ps5-react), which `scripts/get-ps5-react.sh`
fetches and patches.

    scripts/get-ps5-react.sh
    python3 tools/release_app.py           # dist/Ghost-Launcher-PPSA99490.zip

The catalog comes from the releases on GitHub:

    node tools/catalog/build.mjs           # tools/catalog/out/catalog.json
    node tools/catalog/sign.mjs sign       # Ed25519, keys in ~/.config/theghostonline
    python3 tools/bundle_catalog.py        # puts the signed catalog and art in the app

`tests/fake_console.py` fills PS5 React's desktop preview with a pretend console, and
`tests/shots.sh` runs through every screen there. `node --test tests/test_community.mjs`
checks the rules every community app is held to.

## Support

If Ghost Launcher saves you a trip to the computer, you can buy me a coffee.

<a href="https://buymeacoffee.com/theghostonline"><img src="https://cdn.buymeacoffee.com/buttons/v2/default-violet.png" alt="Buy Me a Coffee" height="50"></a> <a href="https://ko-fi.com/theghostonline"><img src="https://raw.githubusercontent.com/theghostonline1/.github/main/assets/kofi-button.png" alt="Support on Ko-fi" height="50"></a>

Can't donate? A star or a bug report with your firmware helps too.
Every release gets posted on Discord, and it's the quickest place to get help: [#ghost-launcher](https://discord.gg/U9zkVYfJMN).

## Credits

The app runs on PS5 React, created by half144 and PS5 React contributors
(https://github.com/half144/ps5-react).

Third-party components and their licences are in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## License

GPL-3.0-or-later, see [LICENSE](LICENSE).

## Disclaimer

Homebrew. Not affiliated with or endorsed by Sony.
