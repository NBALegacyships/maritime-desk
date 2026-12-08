// The screens are shared with Android: copy /web into the desktop package.
const fs = require("fs"), path = require("path");
const src = path.join(__dirname, "..", "..", "web"), dst = path.join(__dirname, "..", "app-web");
fs.rmSync(dst, { recursive: true, force: true });
fs.cpSync(src, dst, { recursive: true });
console.log("copied", fs.readdirSync(dst).length, "files from web/");
