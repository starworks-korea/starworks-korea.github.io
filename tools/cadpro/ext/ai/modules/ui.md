### UI — toolbar icon columns (module: ui, owner: menu/common UI thread)
How many icons sit side by side in the right and left toolbars. Auto = phone 1, wide touch screen 2, PC/laptop 4. A fixed value is remembered in the browser (localStorage `swcad.tbcols`).
```
iconcols            # show the current setting and the columns now in use
iconcols 2          # fix at 2 columns (1, 2, 3 or 4)
iconcols auto       # back to automatic
iconcols next       # cycle Auto → 1 → 2 → 3 → 4 → Auto (same as the button)
```
Korean alias: `아이콘줄수 2`. The same choice is on the View menu (bottom: "Icon Columns: Auto / 1 / 2 / 3 / 4", checked = current) and on the button right of the Language button (icon + current value; each click goes to the next value). Script API: `SWTbCols.get()` ('auto'|'1'|'2'|'3'|'4'), `SWTbCols.cols()` (columns in use), `SWTbCols.set(v)`, `SWTbCols.cycle()`; the page fires the `swtbcols` event after a change.
