// Draws the PNG icons from extension/icons/icon.svg.
import puppeteer from 'puppeteer'; import fs from 'node:fs';
const svg = fs.readFileSync('extension/icons/icon.svg', 'utf8'), b = await puppeteer.launch(), p = await b.newPage();
for (const s of [16, 32, 48, 128]) { await p.setViewport({ width: s, height: s }); await p.setContent(`<style>*{margin:0}svg{display:block;width:${s}px;height:${s}px}</style>${svg}`); await p.screenshot({ path: `extension/icons/${s}.png`, omitBackground: true }); }
await b.close();
