# Where the build stands (23 December 2026)

Start the app: `wsl -d Ubuntu-24.04 -u root -- bash /opt/scilab-web/app/deploy/start.sh`, then open http://localhost:8470 (this computer only).

## Passing at last run (all on the current build)
Browser 18/18, engine 27/27, server and isolation 12/12, data files and toolbox 7/7, Xcos 6/6.

## Added on 23 December 2026
- Name ScilabGraphs, credit line, light/dark button, install card (`web/src/InstallCard.tsx`, `install.ts`), Save to this device (`SaveDevice.tsx`, `device.ts`).
- clc, clc(n), tohome clear the console. `close all` and `clear all` work as the app's own convenience (stated in About). `clear all` in a file is not applied when the file uses `get_absolute_file_path` or `mfilename`, or in files run by another file.
- Fixed: `format("e")` hung the session; `gcf().color_map = ...` failed; `loadXcosLibs()` failed; the phone command box had no height; window commands (doc, edit, browsevar...) open the matching panel, and those with no panel give an error instead of hanging.
- Not tested: a real install on a phone or desktop, and the real folder window (tests use the browser's private folder). Chrome reports no installability errors.

## Left to do
1. Manual examples: all 3,118 were run before today's fixes. Of the 134 that hung, crashed or hit the "permanent variable" fault, the rest of the triage is left: `again`, `recheck`, then `report`. Known: `xload` of a saved 3D figure never finishes (nor does it in plain Scilab here), and `XMLObjects` example crashes Scilab itself.
2. Run `verify/diagrams.ts` (written, never run): 377 shipped Xcos diagrams, opened, saved and simulated. Some may need Modelica or a compiler.
3. Write the feature inventory and compatibility matrix, and `web/public/status.json`, which the About panel needs.
4. Write the architecture/deployment guide, user guide and known limits.
5. Offer a real ATOMS toolbox test (ask first: it needs a download).

## Known drawing differences from Scilab's own picture
Minor ticks and exact font weights differ. "Scilab image" always shows the engine's own picture.
