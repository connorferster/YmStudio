# Tables as grids

## Problem

ymprint lays out records as a table: two or more mappings with the same keys in the same order. Typing those as YAML is slow and error-prone. Engineers also keep tables in spreadsheets, so pasting from Excel has to work.

## Choices

- **Schema-driven, not hard-coded.** A field whose schema accepts "an array of objects" gets the grid; today that is `_table.data`. A new block with such a field gets the grid with no editor change. The value can also be a `$var`.
- **A `$var` table is previewed, not edited.** The rows come from the last inspection (see the variables note) and show read-only. "Copy rows into the document" replaces the `$var` with an inline copy to edit.
- **Cells are typed.** A number stays a number in the YAML, so `length: 6.0` isn't written as `"6.0"`. A text column stays text when a number is typed into it: a mark of `12` is still the string `"12"`.

## Caught

- **Excel's clipboard format.** It is TSV, but a cell holding a tab, a newline or a quote is wrapped in quotes, with quotes doubled inside. A trailing newline is not an empty row, and a quote that doesn't wrap a whole cell is literal (`6" pipe`).
  ```
  mark<TAB>note
  B1<TAB>"two
  lines"
  ```
- **Spreadsheet numbers.** `1,100` is 1100. Leading zeros are codes, so `007` stays text. Yes/No stays text.
- **Pasting at a cell.** Like a sheet, the paste overwrites cells and adds rows and columns past the edges. A single value is an ordinary paste into the cell.
- **Renaming a column.** It is applied when the header loses focus, not on each keystroke: typing `length` must not pass through a clash with an existing `len`. A clash is shown in red and not applied.
- **Grid row markup.** A form row is a `<label>`, which sends any click to its first input. The grid's row is a `<div role=group>` instead.
- **Inter's contextual alternates.** They draw `W310x39` as `W310×39`. That is wrong for data, so grids and variable inputs turn off `calt` and ligatures.

## Known limit

The previewed rows travel as JSON, so a float `6.0` arrives as `6`. Copying the rows into the document writes `6`. ymprint renders that as "6", not "6.0".
