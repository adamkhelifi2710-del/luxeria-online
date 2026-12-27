/* Fabrique le PDF d'impression et les aperçus du carton KOGA.
   npm i --no-save qrcode pdf-lib playwright
   node docs/marketing/carton-koga/fabriquer.mjs "https://adresse-du-jeu/?qr=lieu" "adresse à afficher" [nom-du-lieu] */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const need = createRequire(path.join(process.cwd(), "x.js"));
const QR = need("qrcode"), { PDFDocument } = need("pdf-lib"), { chromium } = need("playwright");
const [link, shown, place = "epreuve"] = process.argv.slice(2);
if (!link || !shown) throw new Error("Donner le lien du QR code et l'adresse à afficher.");

const svg = await QR.toString(link, { type: "svg", errorCorrectionLevel: "M", margin: 0 });
const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 420, height: 860 }, deviceScaleFactor: 3 });
await page.goto(pathToFileURL(path.join(HERE, "carton.html")).href);
await page.evaluate(([svg, shown]) => {
  document.getElementById("qr").innerHTML = svg;
  document.getElementById("url").textContent = shown;
  return document.fonts.ready;
}, [svg, shown]);
for (const [cls, name] of [["r", "recto"], ["v", "verso"]]) {
  const b = await page.locator("." + cls).boundingBox(), mm = b.width / 105;
  await page.screenshot({ path: path.join(HERE, `apercu-${name}.png`), fullPage: true,
    clip: { x: b.x + 3 * mm, y: b.y + 3 * mm, width: 99 * mm, height: 210 * mm } });
}
const pdf = await PDFDocument.load(await page.pdf({ preferCSSPageSize: true, printBackground: true }));
const pt = 72 / 25.4;
for (const p of pdf.getPages()) p.setTrimBox(3 * pt, p.getHeight() - 213 * pt, 99 * pt, 210 * pt);
fs.writeFileSync(path.join(HERE, `carton-koga-${place}.pdf`), await pdf.save());
console.log("Pages :", pdf.getPageCount(), pdf.getPage(0).getSize());
await browser.close();
