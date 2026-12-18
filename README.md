# ESCape32 Configurator

[Open the configurator on GitHub Pages](https://bravo13.github.io/ESCape32Configurator/)

A browser-based editor for one ESCape32 controller at a time. **Read ESC** identifies the firmware target and revision from `info`, then reads the fields returned by `show`. The app does not flash firmware or issue throttle commands.

## How settings are detected

No board list or profile selection is required. Connect one ESC and keep it connected for the entire session. The firmware must support the ESCape32 text CLI (`info`, `show`, `set`, `save` with LF line endings and OK/ERROR replies). The target name identifies the build, not a unique ESC or the physical PCB.

- The editor creates controls only for keys returned by `show`. Known settings use a [field dictionary based on rel17](https://github.com/neoxic/ESCape32/blob/rel17/src/util.c#L415-L530). CLI output does not prove that a sensor or peripheral is installed.
- New fields and values outside known encodings appear in **Raw fields**. They are preserved as read-only. Missing fields are never filled from another board. Input routing, preset throttle and hardware-specific outputs remain protected.
- A new target or revision can use known controls immediately. Before every write, the app compares the target, revision and all returned fields with the last read and requires zero eRPM. It checks each `set` reply, compares the full RAM contents before `save`, then reads again. Any unexpected adjustment cancels the save. A successful CLI readback alone cannot prove that the hardware is suitable.
- **Reset ESC** is a separate operation. Back up the last read in the confirmation dialog. After confirmation the app rechecks the device and verifies that `help` lists `reset`. The [firmware reset](https://github.com/neoxic/ESCape32/blob/rel17/src/util.c#L573-L580) immediately writes its own defaults to flash, including direction and startup sound. The app reads the resulting settings. Review them before using the ESC.
- **Import JSON** opens a saved draft offline. The file must match the connected firmware identity and field list before applying changes. Unrecognized data cannot become executable commands.

## Startup sound

When the firmware reports `music`, open **Startup sound** to load the current native notation, paste your own ESCape32 or RTTTL text, or import a local text file. You can edit tempo and shift RTTTL octaves manually. This follows the [Wi-Fi Link](https://github.com/neoxic/ESCape32/wiki/WiFiLink) approach of converting RTTTL to native notation on the client. Unsupported syntax, out-of-range notes and unrepresentable durations are rejected instead of silently dropping events.

**Play on ESC** sends the [CLI playback command](https://github.com/neoxic/ESCape32/wiki/Configuration#play-music-volume) for the edited text. It energizes the motor windings without saving anything. Remove all propellers. Confirm playback for your own sounds before the first preview. Preview volume starts at 10% and is independent of startup volume. The ESC must report zero eRPM. Playback cannot be interrupted through this CLI.

**Play on Apply** is optional. It previews once when you click **Apply to draft**. Typing, opening a file and reading an ESC never start playback. The next ESC read or disconnect clears the preview permission. **Write ESC** saves the staged change with the other edits. The firmware plays the saved startup sound on power-up.

No tune library or generated music is included. Native sequences are limited to 255 bytes on USB–UART and 59 bytes on the experimental MAVLink bridge. Binary startup effects are preserved but cannot be edited here. Sound data stays out of JSON exports and local storage. Save your source text separately before reloading, resetting or changing ESCs.

## Connect over USB–UART

1. Remove the propellers. With power off, isolate the ESC signal from the flight controller motor output.
2. Use a 3.3 V USB–UART adapter, a common ground and the [ESCape32 two-way single-wire circuit](https://github.com/neoxic/ESCape32/wiki/Configuration#cli-command-line-interface). Power the ESC separately.
3. Open the page in desktop Chrome or Edge. Choose **Connect → USB–UART → Select port**. Close other programs using the port.
4. Keep the signal high while powering up the ESC. Wait at least two seconds, then select **Read ESC**. The CLI uses 38,400 baud, 8N1 and LF.
5. Export the current settings before editing. Review the changes before selecting **Write ESC**. Keep power connected until readback completes. A failed write can leave partial changes in RAM. Power cycle and read again before retrying.

Drafts are stored locally by target and revision. Use **Restore draft** to compare a saved draft with the current device. Export a separate file for each physical ESC. The previous single draft is available only for a matching target and revision. Use **Session log** to check received bytes if a read fails.

Direct USB–UART reading was bench tested with FLYCOLOR3 rev17.3. New targets, resets and sound editing have been tested with simulated serial devices only. Hardware writes and the experimental ArduPilot UART bridge still need verification. The bridge requires a spare physical UART and the same single-wire circuit. A disabled UART can have inactive pins on ArduPlane 4.7.2. Motor-output passthrough is unsupported.

## Local use and tests

Open `index.html` or serve the repository root on localhost. There are no build steps or runtime dependencies. Web Serial requires a secure browser context. All application assets use relative paths.

Run `node test.cjs` with Node.js 22 or newer. To also compare defaults with the official [rel17 binary](https://github.com/neoxic/ESCape32/releases/tag/rel17), set `ESCAPE32_BIN` to the path of `FLYCOLOR3-rev17.3.bin`. Tests use simulated serial ports.

## GitHub Pages

After pushing the repository, open **Settings → Pages → Deploy from a branch**. Select **master** and **/ (root)**, then save. The link at the top works after the first successful deployment. For a fork, update it to match the owner and repository name.
