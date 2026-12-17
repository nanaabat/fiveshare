// Copies the desktop stylesheet (src/app/desktop-ipn.css) to public/desktop-ipn.css so DeskChrome can load it last in <head> at >= 1024px.
import fs from "node:fs";
fs.copyFileSync(new URL("../src/app/desktop-ipn.css", import.meta.url), new URL("../public/desktop-ipn.css", import.meta.url));
