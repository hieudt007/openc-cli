import fs from "node:fs";
import path from "node:path";

export interface RedesignAuditReport {
  hardcodedHexInSections: Array<{ file: string; line: number; match: string }>;
  gsapWarnings: string[];
}

const HEX_RE = /#[0-9a-fA-F]{3,8}\b/g;

export function runRedesignGuards(themeDir: string): RedesignAuditReport {
  const hardcodedHexInSections: RedesignAuditReport["hardcodedHexInSections"] = [];
  const gsapWarnings: string[] = [];

  const sectionsCssDir = path.join(themeDir, "assets", "sections");
  if (fs.existsSync(sectionsCssDir)) {
    for (const name of fs.readdirSync(sectionsCssDir)) {
      if (!name.endsWith(".css")) continue;
      const full = path.join(sectionsCssDir, name);
      const lines = fs.readFileSync(full, "utf8").split("\n");
      lines.forEach((line, idx) => {
        const cleaned = line.replace(/\/\*[\s\S]*?\*\//g, "");
        if (!cleaned.includes(":")) return;
        for (const m of cleaned.matchAll(HEX_RE)) {
          hardcodedHexInSections.push({
            file: `assets/sections/${name}`,
            line: idx + 1,
            match: m[0],
          });
        }
      });
    }
  }

  const customJs = path.join(themeDir, "assets", "theme-custom.js");
  if (fs.existsSync(customJs)) {
    const code = fs.readFileSync(customJs, "utf8");
    const usesGsap = /\bgsap\s*\.\s*(to|from|fromTo|timeline)\b/.test(code);
    if (usesGsap) {
      if (!code.includes("matchMedia") && !code.includes("prefers-reduced-motion")) {
        gsapWarnings.push("assets/theme-custom.js uses GSAP without gsap.matchMedia() or prefers-reduced-motion guard");
      }
      if (!code.includes("shopify:section:load")) {
        gsapWarnings.push("assets/theme-custom.js uses GSAP without shopify:section:load re-init listener");
      }
    }
  }

  return { hardcodedHexInSections, gsapWarnings };
}
