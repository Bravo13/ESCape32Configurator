# ESCape32 Configurator

[Open the configurator on GitHub Pages](https://bravo13.github.io/ESCape32Configurator/)

A single-page editor for one **ESCape32 FLYCOLOR3 rev17.3** controller at a time. Read, compare, edit and verify 46 numeric settings, including read-only target fields. Export and import JSON profiles locally. The app does not flash firmware or issue throttle commands.

## Connect over USB–UART

1. Remove the propellers. With power off, isolate the ESC signal from the flight controller motor output.
2. Use a 3.3 V USB–UART adapter, a common ground and the [ESCape32 two-way single-wire circuit](https://github.com/neoxic/ESCape32/wiki/Configuration#cli-command-line-interface). Power the ESC separately.
3. Open the page in desktop Chrome or Edge. Choose **Connect → USB–UART → Select port**. Close other programs using the port.
4. Keep the signal high while powering up the ESC. Wait at least two seconds, then select **Read ESC**. The CLI uses 38,400 baud, 8N1 and LF.
5. Export the current settings before editing. Review the changes before selecting **Write ESC**. Keep power connected until readback completes. A failed write can leave partial changes in RAM. Power cycle and read again before retrying.

The editor keeps one draft in this browser for the current site. Export it before changing sites, browsers or ESCs. Use **Session log** to check received bytes if a read fails.

Direct USB–UART reading has been bench tested. Hardware writes and the experimental ArduPilot UART bridge still need verification. The bridge requires a spare physical UART and the same single-wire circuit. A disabled UART can have inactive pins on ArduPlane 4.7.2. Motor-output passthrough is unsupported.

## Local use and tests

Open `index.html` or serve the repository root on localhost. There are no build steps or runtime dependencies. Web Serial requires a secure browser context. All application assets use relative paths.

Run `node test.cjs` with Node.js 22 or newer. To also compare defaults with the official [rel17 binary](https://github.com/neoxic/ESCape32/releases/tag/rel17), set `ESCAPE32_BIN` to the path of `FLYCOLOR3-rev17.3.bin`. Tests use simulated serial ports.

## GitHub Pages

After pushing the repository, open **Settings → Pages → Deploy from a branch**. Select **master** and **/ (root)**, then save. The link at the top works after the first successful deployment. For a fork, update it to match the owner and repository name.
