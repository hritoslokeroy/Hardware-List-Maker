# Kitchen Hardware Maker

A local Windows-friendly workbench for turning a photographed kitchen sketch into a reviewed hardware list. It runs in your default browser and exports CSV files for Excel. The five included examples use redrawn layouts and transcribed reference lists. They omit client names, addresses, and phone numbers.

## Run on Windows

1. Extract the download to a folder you can write to.
2. Install [Python 3.10 or later](https://www.python.org/downloads/windows/). Enable **Add Python to PATH** during installation.
3. For sketch scanning, install [Tesseract for Windows](https://tesseract-ocr.github.io/tessdoc/Installation.html#windows) with English language data. Use the default installation path or add its directory to PATH. Manual cabinet entry and export work without Tesseract.
4. Double-click **Start Hardware Maker.bat**. Keep its terminal window open while you work.

From a terminal, the equivalent command is `python server.py --open`. On Linux, use `python3 server.py --open`. The app binds to the local machine by default. Close the terminal or press Ctrl+C to stop the server.

## From sketch to list

1. Import a JPG, PNG, WebP or BMP photo. Import starts a new project and runs a local text scan. Rotate the photo or select an area before scanning again if needed.
2. Review the suggested cabinet IDs. The scan looks for labels such as `C-1` or `C2` and can suggest details written on the same line, such as `3 drawers` or `width 600 mm`. Select a marker to edit it. Use **Mark cabinet** or **+ Cabinet** to add missed cabinets.
3. Check the door, drawer, shelf and handle counts, plus the hinge and channel details. Enter **0** where a count does not apply. Save uncertain entries as drafts. For mixed hardware within one cabinet, split the cabinet into separate entries with distinct IDs, such as C-4A and C-4B. Apply any per-cabinet rule to just one of those entries or account for it with a manual item.
4. Review **Hardware rules** for the current project. Starter rules include one pair per hinged door or standard drawer, one handle per specified handle, and four supports per shelf. These are editable assumptions. **Add item** covers project-specific fittings, screw totals, adhesives and other purchases. New client projects inherit the open project's rules.
5. Compare with the handwritten reference for any of the five examples. The reference is separate from the calculated list. A three-basket kit includes 4″ plain, 6″ plain, 8″ Thali and the PVC cutlery tray. Tandem drawers and bottle pullouts can be specified independently.
6. Confirm all cabinets and check the job-specific fittings before exporting a reviewed list. Draft CSVs identify any unconfirmed quantities. Items whose fitting or count is still unknown do not appear in the totals, so cross-check the list before ordering.

Projects and photos are saved in the browser profile for this app address. Reopen the same address with the same browser profile to switch back to a saved project. Export a CSV when you need a portable copy of the hardware list.

The scan reads text locally. It can miss handwritten labels, misread numbers, and cannot infer the full layout from cabinet outlines. Hinge models, part sizing, quantities, and any stock-specific rules require review. The order lists attached to the examples were transcribed manually, with unclear entries marked for review.
