# Kitchen Hardware Maker

A local Windows-friendly workbench for turning a photographed kitchen sketch into a reviewed hardware list. It runs in your default browser and exports CSV files for Excel. The five included examples use redrawn layouts and transcribed reference lists. They omit client names, addresses, and phone numbers.

## Run on Windows

1. Download and extract the entire ZIP to a folder you can write to. If you’re updating, close the old launcher before opening the updated copy. Your saved projects are available in the same browser profile at the same app address.
2. Install [Python 3.10 or later](https://www.python.org/downloads/windows/). Enable **Add Python to PATH** during installation.
3. Double-click **Start Hardware Maker.bat**. Keep its terminal window open while you work. Use a current version of Edge, Chrome, or Firefox. The ZIP includes the scanner and English language data. Scanning works offline.

From a terminal, the equivalent command is `python server.py --open`. On Linux, use `python3 server.py --open`. The app binds to the local machine by default. Close the terminal or press Ctrl+C to stop the server.

## From sketch to list

1. Import a JPG, PNG, WebP or BMP photo. The app looks for cabinet IDs such as `C-1` or `C2` and scans clear cabinet outlines individually. Rotate the photo or limit the area of the full-sketch scan if needed.
2. Use **Scan a cabinet** and drag around one cabinet, including its notes, if its area was missed or mixed with nearby text. Select an existing cabinet to adjust or rescan its area. The readings can fill in draft details such as `3 drawers`, `90° hinges`, `width 600 mm` and `20 in channels`. The review form shows the recognized text and calculates the cabinet’s hardware from the current values.
3. Check the door, drawer, shelf and handle counts, plus the hinge and channel details. Enter **0** where a count does not apply. Save uncertain entries as drafts. For mixed hardware within one cabinet, split the cabinet into separate entries with distinct IDs, such as C-4A and C-4B. Apply any per-cabinet rule to just one of those entries or account for it with a manual item.
4. Review **Hardware rules** for the current project. Starter rules include one pair per hinged door or standard drawer, one handle per specified handle, and four supports per shelf. These are editable assumptions. Use **Add item** for fittings, screw totals and other purchases. Assign the item to a cabinet or to the whole job. New client projects inherit the open project's rules.
5. Compare with the handwritten reference for any of the five examples. The reference is separate from the calculated list. A three-basket kit includes 4″ plain, 6″ plain, 8″ Thali and the PVC cutlery tray. Tandem drawers and bottle pullouts can be specified independently.
6. Select a cabinet or **Whole project** above the hardware list to view or export its quantities. Confirm all cabinets and check the job-specific fittings before exporting a reviewed list. Draft CSVs identify unconfirmed quantities. Cross-check the list for parts that still need a fitting or count.

Projects and photos are saved in the browser profile for this app address. Reopen the same address with the same browser profile to switch back to a saved project. Export a CSV when you need a portable copy of the hardware list.

The scan reads text in the browser. It can miss handwritten labels, misread numbers, or miss outlines on tilted photos. Review each cabinet’s counts, sizing and fittings before confirming. The example order lists were transcribed, with unclear entries marked for review. [Bundled OCR components](web/vendor/ocr/README.md)
