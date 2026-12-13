// Builds the source images `npm run app:assets` turns into Android icons and
// splash screens, from public/logo.png on the rail green. Run: node capacitor/make-assets.cjs
const sharp = require("sharp");
const path = require("node:path");
const out = (name) => path.join(__dirname, "assets", name);
const logo = path.join(__dirname, "..", "public", "logo.png");
const green = { r: 15, g: 34, b: 25, alpha: 1 };
const onGreen = async (size, logoSize, name) =>
  sharp({ create: { width: size, height: size, channels: 4, background: green } })
    .composite([{ input: await sharp(logo).resize(logoSize, logoSize).toBuffer(), gravity: "center" }])
    .png()
    .toFile(out(name));

(async () => {
  // Legacy square icon: the round badge filling most of the tile.
  await onGreen(1024, 900, "icon-only.png");
  // Adaptive icon: launchers crop to the centre 66%, so the badge sits inside it.
  await sharp({ create: { width: 1024, height: 1024, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: await sharp(logo).resize(640, 640).toBuffer(), gravity: "center" }])
    .png()
    .toFile(out("icon-foreground.png"));
  await sharp({ create: { width: 1024, height: 1024, channels: 4, background: green } }).png().toFile(out("icon-background.png"));
  // Splash: the badge small in the middle of the rail green.
  await onGreen(2732, 720, "splash.png");
  await onGreen(2732, 720, "splash-dark.png");
  console.log("assets ready");
})();
