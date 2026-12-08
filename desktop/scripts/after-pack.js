// macOS app built on a Mac: give it an ad-hoc signature so it opens on Apple
// Silicon. When the Mac app is built on Linux, the workflow signs it instead.
const { execFileSync } = require("child_process");
const path = require("path");
exports.default = async function (context) {
  if (context.electronPlatformName !== "darwin" || process.platform !== "darwin") return;
  const app = path.join(context.appOutDir, context.packager.appInfo.productFilename + ".app");
  execFileSync("codesign", ["--force", "--deep", "--sign", "-", app], { stdio: "inherit" });
  console.log("ad-hoc signed", app);
};
