# Kitchen Hardware Maker

Kitchen Hardware Maker is a Windows desktop app that converts a photographed kitchen sketch into an editable 2D layout and a hardware list. It includes five checked examples and uses local OCR with bundled English and Bengali data.

## Install on Windows

1. Download [Kitchen Hardware Maker for Windows x64](https://github.com/hritoslokeroy/Hardware-List-Maker/raw/refs/heads/main/downloads/Kitchen-Hardware-Maker-x64.msi).
2. Open the MSI on a Windows 10 or 11 x64 computer. It installs for the current user. Open **Kitchen Hardware Maker** from the Start menu.
3. The installer includes the app and the scanner. The desktop window uses Microsoft Edge WebView2 when available. On a computer without WebView2, the app opens in the default browser. Keep the app’s small launcher window open while using the browser.

Use Windows **Settings → Apps → Installed apps** to uninstall. The installer is unsigned. Your project's backup file keeps its photo, layout, rules and parts together.

## From photo to hardware list

1. **Import layout + cut list.** Choose a JPG, PNG, WebP or BMP layout image and its cut list PDF. Both are required to view or export calculated hardware. The app uses the PDF cabinet IDs and the sketch to build an editable layout. Select **English + Bengali** and convert again when the sketch uses both languages.
2. Turn on **Show original sketch** to compare with the photo. Move and resize the boxes, draw missing cabinets, and add or correct annotations. **Read area** scans a smaller piece of the drawing. A dimension annotation can update the width, depth or height of a selected cabinet.
3. Open each cabinet to review its dimensions, doors, drawers, shelves and fittings. Use 0 for an unused count and leave uncertain details as a draft. Choose your actual hinge types, basket sizes and channel lengths.
4. Check the **Hardware list** for the whole project or one cabinet. Edit the hardware rules and add fittings or fasteners as needed. Use **Export CSV** for Excel and **Export layout PNG** for the clean drawing. Review all cabinets and job-specific fittings before marking the list checked.
5. Use **Save project backup** to save your own layout. Use **Open project backup** to open it again. The installed desktop app has its own local project storage.

Draft lists include identified fittings with a **Size to confirm** status when a size is missing. The CSV leaves the size cell blank for those rows. **Match cabinets** looks for **3D**, **T.D.** and **B.T.** in cabinet outlines with compatible cut-list parts, including sideways drawer labels. Open the cabinet to check the evidence or change its fittings. A tandem drawer uses its own runners. Separate drawer channels are listed for standard basket or drawer fronts.

Select a quantity in the whole-project hardware list to enter the factory-reviewed total for that item. **Use calculated quantity** clears the reviewed total. Cabinet views continue to show the calculated contribution for each cabinet.

The example comparison uses quantities read from the supplied order sheets. Blank units, crossed-out rows, uncertain writing, and possible mismatched cabinet callouts are flagged for review. Example layouts omit client contact details. The diagram is an editable trace. Check the original measurements and usable clearances before ordering.

### Use a cut list PDF

Use an Excel or cutting-software export with selectable text and columns for **Cabinet name**, **Part name**, **Cut length**, **Cut width** and **Qty**. The app reads the PDF locally. It groups parts by cabinet ID across pages, matches separately printed quantity pages to their part rows and reads explicit overall dimensions written as width × depth × height in millimetres. For an existing project, add whichever file is missing from the project header.

Open a cabinet to see its cut sizes and the evidence behind its draft match. **Match cabinets** uses readable sketch IDs, outline proportions and door or drawer divisions together with the cut list. For any cabinet marked **To place**, open it, select **Place on sketch** and drag its outline over the photo. Select a type for cabinets marked **Set type**. Unreviewed OCR notes stay in **Measurements & notes**.

Cut sizes describe individual parts. Verify exterior sizes, cabinet and mounting types, and the fitting specifications needed for purchasing. **Hardware list** uses the editable cabinet fields to calculate draft quantities.

## Semi-modular hardware rules

New projects use these rules by default. In **Hardware list**, turn on **Semi-modular rules** for an older project to use the new calculations. Review any manual additions for parts that the app now calculates.

- For an upper cabinet, each putty strip uses the cabinet width unless you enter its length. Each 300 mm or part thereof adds one 50 mm screw and one 30 mm screw per strip. Each upper cabinet also adds eight 25 mm screws.
- For a base cabinet, count shared verticals once. The app adds one 1 × 1 L bracket per frame vertical, two per full vertical and four per lower shelf. A framed cabinet defaults to one frame vertical per side. A 3D basket cabinet defaults to two full sides, for four brackets. Enter the actual counts for shared frames or other cabinet construction.
- With **Count 36 mm screws per front** enabled in **Hardware rules**, automatic lower fixing uses five screws per door and ten per drawer fascia. A bottle pullout uses eight. The per-cabinet setting uses eight for a hardware cabinet or four for a frame-door cabinet. The app adds three 30 mm screws per side set to **Frame-to-cabinet join**. Granite and sides without a join add zero. Each L bracket adds two 25 mm screws.
- Each door uses one pair of 0° hinges by default. Select 8° for the cabinet on a shared vertical. A base or upper corner cabinet with two linked doors uses one pair of 180° hinges for its first door and one pair of 90° hinges for its attached door. Each upper door gets one 6″ handle.
- Each hinge pair adds twelve 5/8″ screws and each separate channel pair adds eight. Each tandem box adds eighteen for its bottom, back and fascia. Each bottle pullout or regular basket fascia adds eight. The 5/8″ bracket allowance uses two screws per bracket, with one bracket per frame vertical and two per hardware unit. Reviewers can enter **L brackets counted for 5/8″ screws** to carry a checked allowance forward. A 3D basket kit has three basket fronts and three separate channel pairs. Enter the total in **Basket fronts** when it differs from the default.
- Each shelf adds four **Shelf bottom 5/8″ screws** on its own order line. The whole kitchen adds one Ararite and one Hetex. Existing manual quantities for those products take precedence over the defaults.

## Develop and build

The desktop host is Go with an embedded web editor. The OCR and PDF reader assets and licenses are bundled locally. [OCR](web/vendor/ocr/README.md) · [PDF.js](web/vendor/pdf/README.md)

- Use Go 1.23 or later. Run `go run . --serve` in this directory and open the printed local address to test the editor in a browser.
- On Linux with Go and `wixl` installed, run `./packaging/build-windows.sh` to produce `build/Kitchen-Hardware-Maker-x64.msi`. Set `GO` or `WIXL` to an executable path if needed. The build uses pinned Go modules and includes the scanner assets.
- The MSI contains the x64 app, a Start menu shortcut, and license notices. The executable hosts the editor on the local computer. The scanner runs offline in the browser or WebView2.
