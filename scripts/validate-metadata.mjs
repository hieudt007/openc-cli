/**
 * VENDORED from web-base `scripts/validate-metadata.mjs`
 * (hieudt007/web-base, master b10cc93b69c18fd6d756f49759f3e77ed698c971, blob 3468af29a64c82c84e463fc854720ca3b26a941e). Fetched 2026-12-10 via GitHub MCP.
 * Copied verbatim except this header and the import rewires noted below.
 * Standalone (node only). NOTE: scans src/graphql/metadata/objects relative to repo root — that directory does not exist in openc-cli, so it exits 1 here until wired to a theme/metadata input.
 * See src/vendor/README.md.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const objectsDir = path.join(rootDir, 'src', 'graphql', 'metadata', 'objects');

console.log('======================================================');
console.log('   🛡️  METADATA AMPERSAND (&) BAN AUDIT SCANNER       ');
console.log('======================================================');
console.log(`Scanning directory: ${objectsDir}\n`);

if (!fs.existsSync(objectsDir)) {
  console.error(`❌ Directory not found: ${objectsDir}`);
  process.exit(1);
}

const files = fs.readdirSync(objectsDir).filter((f) => f.endsWith('.ts'));

let errorCount = 0;
const violations = [];

// Regex to detect '&' character inside string literals or values
// Matches: '...&...', "...&...", `...&...`
const stringLiteralRegex = /(['"`])([^'"`\r\n]*&[^'"`\r\n]*)\1/g;

for (const file of files) {
  const filePath = path.join(objectsDir, file);
  const content = fs.readFileSync(filePath, 'utf-8');
  const lines = content.split('\n');

  lines.forEach((line, index) => {
    // Strip comments
    const trimmed = line.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*')) {
      return;
    }

    let match;
    stringLiteralRegex.lastIndex = 0;
    while ((match = stringLiteralRegex.exec(line)) !== null) {
      const offendingString = match[2];
      // Exclude logical operator &&
      if (offendingString.includes('&&')) {
        continue;
      }
      errorCount++;
      violations.push({
        file,
        line: index + 1,
        content: offendingString.trim(),
        fullLine: trimmed,
      });
    }
  });
}

if (violations.length > 0) {
  console.error(`❌ FAILED: Found ${violations.length} forbidden ampersand ('&') violations in metadata:\n`);
  for (const v of violations) {
    console.error(`  - [${v.file}:${v.line}] "${v.content}"`);
    console.error(`    Line: ${v.fullLine}\n`);
  }
  console.error('⛔ RULE: The ampersand character ("&") is STRICTLY FORBIDDEN in metadata object labels, group names, section names, and options.');
  console.error('👉 Use clean single or compound terms instead (e.g. "Customer", "Pricing", "Status", "Attribution").\n');
  process.exit(1);
}

console.log(`✔ PASS: Zero '&' characters detected across all ${files.length} metadata object definitions.`);
console.log('------------------------------------------------------\n');
process.exit(0);
