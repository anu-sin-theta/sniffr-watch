// Draws the PNG icons from the SVGs. Small sizes use a simpler drawing.
import puppeteer from 'puppeteer'; import fs from 'node:fs';
const read = (f) => fs.readFileSync(`extension/icons/${f}.svg`, 'utf8'), b = await puppeteer.launch(), p = await b.newPage();
for (const s of [16, 32, 48, 128]) { await p.setViewport({ width: s, height: s }); await p.setContent(`<style>*{margin:0}svg{display:block;width:${s}px;height:${s}px}</style>${read(s < 48 ? 'icon-small' : 'icon')}`); await p.screenshot({ path: `extension/icons/${s}.png`, omitBackground: true }); }
await b.close();
