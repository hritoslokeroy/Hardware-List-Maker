# Kitchen Hardware Maker

Kitchen Hardware Maker is a Windows desktop app that converts a photographed kitchen sketch into an editable 2D layout and a hardware list. It includes five checked examples and uses local OCR with bundled English and Bengali data.

## Install on Windows

1. Download [Kitchen Hardware Maker for Windows x64](https://github.com/hritoslokeroy/Hardware-List-Maker/raw/refs/heads/main/downloads/Kitchen-Hardware-Maker-x64.msi).
2. Open the MSI on a Windows 10 or 11 x64 computer. It installs for the current user. Open **Kitchen Hardware Maker** from the Start menu.
3. The installer includes the app and the scanner. The desktop window uses Microsoft Edge WebView2 when available. On a computer without WebView2, the app opens in the default browser. Keep the app’s small launcher window open while using the browser.

Use Windows **Settings → Apps → Installed apps** to uninstall. The installer is unsigned. Your project's backup file keeps its photo, layout, rules and parts together.

## From photo to hardware list

1. **Import a sketch.** Choose a JPG, PNG, WebP or BMP image. The app traces cabinet boxes and places recognized measurements and writing on the layout. Select **English + Bengali** and convert again when the sketch uses both languages.
2. Turn on **Show original sketch** to compare with the photo. Move and resize the boxes, draw missing cabinets, and add or correct annotations. **Read area** scans a smaller piece of the drawing. A dimension annotation can update the width, depth or height of a selected cabinet.
3. Open each cabinet to review its dimensions, doors, drawers, shelves and fittings. Use 0 for an unused count and leave uncertain details as a draft. Choose your actual hinge types, basket sizes and channel lengths.
4. Check the **Hardware list** for the whole project or one cabinet. Edit the hardware rules and add fittings or fasteners as needed. Use **Export CSV** for Excel and **Export layout PNG** for the clean drawing. Review all cabinets and job-specific fittings before marking the list checked.
5. Use **Save project backup** to save your own layout. Use **Open project backup** to open it again. The installed desktop app has its own local project storage.

The example comparison uses quantities read from the supplied order sheets. Blank units, crossed-out rows, uncertain writing, and possible mismatched cabinet callouts are flagged for review. Example layouts omit client contact details. The diagram is an editable trace. Check the original measurements and usable clearances before ordering.

## Develop and build

The desktop host is Go with an embedded web editor. The OCR assets, languages and notices are in [web/vendor/ocr](web/vendor/ocr/README.md).

- Use Go 1.23 or later. Run `go run . --serve` in this directory and open the printed local address to test the editor in a browser.
- On Linux with Go and `wixl` installed, run `./packaging/build-windows.sh` to produce `build/Kitchen-Hardware-Maker-x64.msi`. Set `GO` or `WIXL` to an executable path if needed. The build uses pinned Go modules and includes the scanner assets.
- The MSI contains the x64 app, a Start menu shortcut, and license notices. The executable hosts the editor on the local computer. The scanner runs offline in the browser or WebView2.
