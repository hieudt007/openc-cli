#!/usr/bin/env node
// Write themes/_system/<theme>/screenshot.png: the full home page with demo data,
// the picture web-base shows in its theme picker.
// Usage: node scripts/capture-theme-screenshots.mjs <theme...>
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";
import sharp from "sharp";
import { findBrowserExecutable } from "./lib/chrome.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const themes = process.argv.slice(2);
if (!themes.length) { console.error("usage: node scripts/capture-theme-screenshots.mjs <theme...>"); process.exit(2); }
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: findBrowserExecutable(), headless: "new", args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"] });
let port = 3400;

for (const theme of themes) {
  const dir = join(root, "themes", "_system", theme);
  const host = `http://localhost:${++port}`;
  // A theme without its own demo package borrows Atelier's so the picture is not empty.
  const own = join(dir, "demo");
  const data = ["--data", existsSync(join(own, "manifest.json")) ? own : join(root, "themes", "_system", "atelier", "demo")];
  const server = spawn(process.execPath, [join(root, "bin", "openc.mjs"), "serve", dir, ...data, "--port", String(port), "--db", ":memory:"], { cwd: root, stdio: "ignore" });
  const page = await browser.newPage();
  try {
    for (let i = 0; ; i++) {
      try { await fetch(host); break; } catch (e) { if (i > 90) throw e; await wait(1000); }
    }
    await page.setViewport({ width: 1280, height: 800 });
    await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
    await page.goto(`${host}/?locale=vi`, { waitUntil: "load", timeout: 60000 });
    // Scroll through the page so lazy images and reveal-on-scroll sections load.
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 500) {
        scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 120));
      }
      scrollTo(0, 0);
    });
    await page.addStyleTag({ content: "[data-reveal]{opacity:1!important;transform:none!important;visibility:visible!important}[data-cookie-consent],.cookie-consent,.cookie-banner,.floating-contact,[data-floating-contact],[data-sticky-atc]{display:none!important}" });
    await wait(1500);
    // Cookie bars, popups, drawers and floating buttons sit on top of the page; drop them.
    await page.evaluate(() => {
      for (const el of document.querySelectorAll("body *")) {
        const overlay = getComputedStyle(el).position === "fixed" || el.matches("dialog, [role=dialog], [class*=cookie], [data-cookie], [class*=popup]");
        if (overlay && !el.matches("body > header, header, main") && !el.closest("header") && !el.querySelector("main")) el.style.setProperty("display", "none", "important");
      }
    });
    await wait(300);
    const shot = await page.screenshot({ fullPage: true });
    await sharp(shot).resize({ width: 800 }).png({ palette: true, quality: 80 }).toFile(join(dir, "screenshot.png"));
    console.log(`${theme}: ok`);
  } catch (e) {
    console.error(`${theme}: ${e.message}`);
    process.exitCode = 1;
  } finally {
    await page.close();
    server.kill();
  }
}
await browser.close();
