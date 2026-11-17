# Ghost Launcher

[![Buy Me a Coffee](https://img.shields.io/badge/Buy_Me_a_Coffee-Support_this_project-8466FF?style=for-the-badge&logo=buymeacoffee&logoColor=white)](https://buymeacoffee.com/theghostonline) [![Ko-fi](https://img.shields.io/badge/Ko--fi-8466FF?style=for-the-badge&logo=kofi&logoColor=white)](https://ko-fi.com/theghostonline) [![Discord](https://img.shields.io/badge/Discord-%23ghost--launcher-8466FF?style=for-the-badge&logo=discord&logoColor=white)](https://discord.gg/U9zkVYfJMN)

Every theghostonline app on your PS5, in one place. Pick one from the deck, press
Install, and it downloads, checks and installs itself. Updates show up on their own.

## What's in it

- Ghost VR, PS5VR, Ghost Play, Ghost Stream, Nuvio PS5 and LZ4 Compression
- The HITMAN 3, 007 First Light and Gran Turismo 7 online servers, app and payloads together
- Game Updater is there too, greyed out until 13.60 has fpkg
- Install, update, pick an older version, roll back and remove, with a download queue
- Payloads go into Payload Manager, and the ones that need it start with the console
- Every download is checked against the SHA-256 in a signed catalog
- Open an app straight from the launcher
- It updates itself

## Requirements

A jailbroken PS5 with ShadowMount+ for the home screen tiles, and Payload Manager
for the apps that come with a payload. Tested on 13.60.

## Install

1. Download `Ghost-Launcher-PPSA99490.zip` from the
   [latest release](https://theghostonline.dev/theghostonline/Ghost-Launcher/releases/latest).
2. Unzip it and copy the `PPSA99490` folder to `/data/homebrew/` on the console.
   ShadowMount+ puts it on your home screen.
3. Open it.

## Using it

Left and right turn the deck. Cross opens the card in the middle, Square installs,
updates or opens it, Triangle shows your downloads. L1 and R1 move between Discover,
Apps, PS VR2, Online, Library and Settings.

A new app gets its home screen tile once Ghost Launcher is closed, because ShadowMount+
only looks for new apps while nothing's running. Open does that for you: Ghost
Launcher closes, and the app opens as soon as its tile is there.

Apps you installed by hand show up as installed, and their updates go where they
already are. Library has everything on your console and an Update all button.

## Building

It builds on a Mac (Apple silicon). The app runs on
[PS5 React](https://github.com/half144/ps5-react), which `scripts/get-ps5-react.sh`
fetches and patches.

    scripts/get-ps5-react.sh
    python3 tools/release_app.py           # dist/Ghost-Launcher-PPSA99490.zip

The catalog comes from the releases on theghostonline.dev:

    node tools/catalog/build.mjs           # tools/catalog/out/catalog.json
    node tools/catalog/sign.mjs sign       # Ed25519, keys in ~/.config/theghostonline
    python3 tools/bundle_catalog.py        # puts the signed catalog and art in the app

`tests/fake_console.py` fills PS5 React's desktop preview with a pretend console, and
`tests/shots.sh` runs through every screen there.

## Support

If Ghost Launcher saves you a trip to the computer, you can buy me a coffee.

<a href="https://buymeacoffee.com/theghostonline"><img src="https://cdn.buymeacoffee.com/buttons/v2/default-violet.png" alt="Buy Me a Coffee" height="50"></a> <a href="https://ko-fi.com/theghostonline"><img src="https://theghostonline.dev/assets/img/kofi-button.png" alt="Support on Ko-fi" height="50"></a>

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
