/**
 * VENDORED from web-base `scripts/clone_workflow_gate.mjs`
 * (hieudt007/web-base, master b10cc93b69c18fd6d756f49759f3e77ed698c971, blob b775c55410be00c0ab87a4d4c84eba062a140fcc). Fetched 2026-12-10 via GitHub MCP.
 * Copied verbatim except this header and the import rewires noted below.
 * Standalone (node only). Spawns scripts/validateCloneDomLock.ts via the repo's node_modules/tsx; references web-base runtime (http://<tenant>.localhost:3041) in help text only.
 * See src/vendor/README.md.
 */
/**
 * CLONE_WORKFLOW_GATE.MJS
 * Stage-Gate Enforcer for Lean Coordinator + Dynamic Subagent Theme Clone Workflow.
 * Prevents skipping stages, incomplete section coverage, or marking sections done without X-ray & Runtime gates.
 *
 * Commands:
 *   node scripts/clone_workflow_gate.mjs init <themeDir> --base-url http://<tenant>.localhost:3041 --routes "/,/collections/all,/products/<handle>"
 *   node scripts/clone_workflow_gate.mjs list-sections <themeDir>
 *   node scripts/clone_workflow_gate.mjs set-plan <themeDir> (--plan '<json>' | --plan-file <path>)
 *   node scripts/clone_workflow_gate.mjs gen-prompt <themeDir> --group <groupName>
 *   node scripts/clone_workflow_gate.mjs complete-group <themeDir> --group <name> --files "a.liquid,b.liquid"
 *   node scripts/clone_workflow_gate.mjs pass-gate <themeDir> --gate <stage1_baseline|stage2_shared_core|stage2_aggregate|stage3a_core_css|stage3b_final> [--base-url ...] [--routes ...] [--skip-runtime]
 *   node scripts/clone_workflow_gate.mjs status <themeDir>
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

function parseArgs() {
  const positionals = [];
  const flags = {};
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) {
      positionals.push(a);
      continue;
    }
    const eq = a.indexOf('=');
    if (eq !== -1) {
      flags[a.slice(2, eq)] = a.slice(eq + 1);
    } else if (argv[i + 1] && !argv[i + 1].startsWith('--')) {
      flags[a.slice(2)] = argv[++i];
    } else {
      flags[a.slice(2)] = true;
    }
  }
  return { cmd: positionals[0] || 'status', themeDir: positionals[1] || '', flags };
}

function statePath(themeDir) {
  return path.join(path.resolve(themeDir), '.cache', 'workflow_state.json');
}

function loadState(themeDir) {
  const p = statePath(themeDir);
  if (!fs.existsSync(p)) {
    throw new Error(`Workflow state not initialized at ${p}. Run 'init' first.`);
  }
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function saveState(themeDir, state) {
  const p = statePath(themeDir);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  state.updatedAt = new Date().toISOString();
  fs.writeFileSync(p, JSON.stringify(state, null, 2), 'utf8');
}

function runCmd(cmd, args) {
  console.log(`▶ ${cmd} ${args.join(' ')}`);
  execFileSync(cmd, args, { stdio: 'inherit', shell: false });
}

function runTsx(scriptPath, extraArgs = []) {
  const tsxCli = path.resolve(process.cwd(), 'node_modules/tsx/dist/cli.mjs');
  runCmd(process.execPath, [tsxCli, scriptPath, ...extraArgs]);
}

function listAllSectionFiles(absTheme) {
  const dir = path.join(absTheme, 'sections');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith('.liquid')).sort();
}

function detectThemeContracts(absTheme) {
  const snippetsDir = path.join(absTheme, 'snippets');
  const snippets = fs.existsSync(snippetsDir)
    ? fs.readdirSync(snippetsDir).filter((f) => f.endsWith('.liquid')).sort()
    : [];
  const assetsDir = path.join(absTheme, 'assets');
  let usesFColumnsVars = false;
  if (fs.existsSync(assetsDir)) {
    for (const f of fs.readdirSync(assetsDir).filter((x) => x.endsWith('.css'))) {
      if (fs.readFileSync(path.join(assetsDir, f), 'utf8').includes('--f-columns-')) {
        usesFColumnsVars = true;
        break;
      }
    }
  }
  return { snippets, usesFColumnsVars };
}

function verifyStage1Files(themeDir) {
  const abs = path.resolve(themeDir);
  const required = [
    path.join(abs, 'config', 'settings_schema.json'),
    path.join(abs, 'config', 'settings_data.json'),
    path.join(abs, 'screenshot.png'),
    path.join(abs, '.cache', 'dom_lock.json'),
  ];
  const missing = required.filter((f) => !fs.existsSync(f)).map((f) => path.relative(abs, f));
  if (missing.length) {
    throw new Error(`Missing required Stage 1 deliverables: ${missing.join(', ')}`);
  }
  const schema = JSON.parse(fs.readFileSync(path.join(abs, 'config', 'settings_schema.json'), 'utf8'));
  const info = Array.isArray(schema) ? schema.find((b) => b?.name === 'theme_info') : null;
  if (!info || info.section_prefix !== 'os') {
    throw new Error('config/settings_schema.json must start with theme_info block setting section_prefix: "os".');
  }
}

const ORDERED_GATES = [
  'stage1_baseline',
  'stage2_shared_core',
  'stage2_aggregate',
  'stage3a_core_css',
  'stage3b_final',
];

function assertPrereqs(state, gateName) {
  const idx = ORDERED_GATES.indexOf(gateName);
  if (idx === -1) throw new Error(`Unknown gate "${gateName}". Expected one of: ${ORDERED_GATES.join(', ')}`);
  for (let i = 0; i < idx; i++) {
    const prev = ORDERED_GATES[i];
    if (state.gates[prev]?.status !== 'passed') {
      throw new Error(`Blocked: gate "${prev}" must pass before "${gateName}".`);
    }
  }
}

function main() {
  const { cmd, themeDir, flags } = parseArgs();
  if (!themeDir) {
    console.error('Usage: node scripts/clone_workflow_gate.mjs <init|status|complete-group|pass-gate> <themeDir> [flags]');
    process.exit(1);
  }
  const absTheme = path.resolve(themeDir);

  if (cmd === 'init') {
    const state = {
      themeDir: path.relative(process.cwd(), absTheme).replace(/\\/g, '/'),
      baseUrl: String(flags['base-url'] || ''),
      routes: String(flags.routes || '/,/collections/all'),
      forbidTerms: String(flags['forbid-terms'] || ''),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      gates: {
        stage1_baseline: { status: 'pending' },
        stage2_shared_core: { status: 'pending' },
        stage2_aggregate: { status: 'pending' },
        stage3a_core_css: { status: 'pending' },
        stage3b_final: { status: 'pending' },
      },
      stage2Groups: {},
    };
    saveState(absTheme, state);
    console.log('✅ Initialized clone workflow state:', statePath(absTheme));
    return;
  }

  const state = loadState(absTheme);

  if (cmd === 'status') {
    console.log(JSON.stringify({
      themeDir: state.themeDir,
      baseUrl: state.baseUrl,
      routes: state.routes,
      gates: state.gates,
      plannedGroups: state.plannedGroups || {},
      stage2Groups: state.stage2Groups,
    }, null, 2));
    return;
  }

  if (cmd === 'list-sections') {
    const allSections = listAllSectionFiles(absTheme);
    const { snippets, usesFColumnsVars } = detectThemeContracts(absTheme);
    console.log(JSON.stringify({
      themeDir: state.themeDir,
      totalSections: allSections.length,
      sections: allSections,
      snippets,
      usesFColumnsVars,
    }, null, 2));
    return;
  }

  if (cmd === 'set-plan') {
    let rawPlan = '';
    if (flags['plan-file']) {
      rawPlan = fs.readFileSync(path.resolve(String(flags['plan-file'])), 'utf8');
    } else if (flags.plan) {
      rawPlan = String(flags.plan);
    } else {
      throw new Error('Missing --plan "<json>" or --plan-file <path>');
    }
    const parsed = JSON.parse(rawPlan);
    const allSections = listAllSectionFiles(absTheme);
    const validSet = new Set(allSections);
    const covered = new Set();
    const plannedGroups = {};

    for (const [grpName, spec] of Object.entries(parsed)) {
      const rawFiles = Array.isArray(spec) ? spec : (Array.isArray(spec?.files) ? spec.files : []);
      if (!rawFiles.length) throw new Error(`Group "${grpName}" has empty files list.`);
      const normFiles = [];
      for (const rf of rawFiles) {
        const f = path.basename(String(rf).trim());
        const fileName = f.endsWith('.liquid') ? f : `${f}.liquid`;
        if (!validSet.has(fileName)) {
          throw new Error(`Group "${grpName}" references nonexistent section: ${fileName}`);
        }
        if (covered.has(fileName)) {
          throw new Error(`Duplicate section "${fileName}" across groups (found again in "${grpName}").`);
        }
        covered.add(fileName);
        normFiles.push(fileName);
      }
      const dom = (!Array.isArray(spec) && spec?.domain) ? String(spec.domain) : grpName;
      plannedGroups[grpName] = { domain: dom, files: normFiles };
    }

    const uncovered = allSections.filter((f) => !covered.has(f));
    if (uncovered.length) {
      throw new Error(`Plan missed ${uncovered.length} sections: ${uncovered.join(', ')}`);
    }

    state.plannedGroups = plannedGroups;
    saveState(absTheme, state);
    console.log(JSON.stringify({
      themeDir: state.themeDir,
      mode: 'ai_plan_validated',
      totalSections: allSections.length,
      groupCount: Object.keys(plannedGroups).length,
      plannedGroups,
    }, null, 2));
    return;
  }

  if (cmd === 'gen-prompt') {
    const group = String(flags.group || '').trim();
    const planned = state.plannedGroups?.[group];
    const files = flags.files
      ? String(flags.files).split(',').map((s) => path.basename(s.trim())).filter(Boolean)
      : planned?.files;
    if (!group || !files || files.length === 0) {
      throw new Error(`Group "${group}" not found in plannedGroups. Run "list-sections" + "set-plan" first or pass --files.`);
    }
    const { snippets, usesFColumnsVars } = detectThemeContracts(absTheme);
    const domain = planned?.domain || group;
    const needsHotspotOrPicker = files.some((f) => /lookbook|shoppable|feed|featured|collection|footer|header|hotspot/.test(f));

    const promptLines = [
      `NHIỆM VỤ SUBAGENT GIAI ĐOẠN 2 — NHÓM "${group}" (domain: ${domain})`,
      ``,
      `1. RANH GIỚI FILE & BẢO MẬT SANDBOX (BẮT BUỘC):`,
      `   - CHỈ được đọc/sửa bên trong theme đang clone: ${state.themeDir}`,
      `   - Files được phép sửa (Allowed): ${files.map((f) => `${state.themeDir}/sections/${f}`).join(', ')}`,
      `   - CẤM đụng vào: layout/, snippets/, config/, templates/*.json và các sections/ thuộc nhóm khác.`,
      `   - TUYỆT ĐỐI CẤM mở, đọc hoặc copy code từ bất kỳ thư mục theme nào khác ngoài ${state.themeDir}.`,
      ``,
      `2. HỢP ĐỒNG SNIPPETS & CSS CỦA THEME NÀY:`,
      `   - Snippets đang có: ${snippets.length ? snippets.join(', ') : '(chưa có)'}`,
      `   - Icon SVG dùng: {% icon '<tên-file-trong-assets-icons>' %} (cấm inline <svg>, trừ placeholder_svg_tag).`,
      usesFColumnsVars
        ? `   - LƯU Ý CSS GRID: CSS gốc dùng biến --f-columns-mobile / --f-columns-md / --f-columns-lg (inline style="--f-columns-..."), KHÔNG dùng class Tailwind tự chế.`
        : `   - Giữ nguyên 100% class HTML/CSS gốc của section và data-* JS hooks hiện có.`,
      ``,
      `3. QUY TRÌNH THỰC THI 3 BƯỚC CHO TỪNG SECTION (BẮT BUỘC):`,
      `   - BƯỚC A (Chụp X-Quang tổng quan): Chạy 'node scripts/profile_section_slots.mjs <đường_dẫn_file>' (hoặc đọc section đó trong ${state.themeDir}/.cache/section_xray.json) để nhìn toàn cảnh: slots, domainAudit (tính năng thiếu), siblingMatrices (biến thể anh em phải giữ {% if %}), CSS theo instance & URL cứng.`,
      `   - BƯỚC B (Kết hợp 3 nguồn để thiết kế Schema & Liquid):`,
      `       (1) Dữ liệu X-Quang script vừa soi ở Bước A`,
      `     + (2) Tư duy Shopify Liquid OS 2.0 đã được train về đúng UX/tính năng của section này`,
      `     + (3) Rule Web-Base trong .agents/skills/theme-clone/references/stage2-liquid-patterns.md (${needsHotspotOrPicker ? 'đặc biệt Rule chia settings/blocks, Schema Pickers & image_point' : 'Rule chia settings/blocks, Schema Pickers & Escape'}) & bảng biến/API duy nhất được phép dùng tại .agents/skills/theme-clone/references/backend-contract.md.`,
      `   - BƯỚC C (Chuẩn hóa & Nộp Gate):`,
      `       * Mở trực tiếp từng section HTML/CSS được giao, giữ 100% layout & class gốc.`,
      `       * Chưa gán dữ liệu trên Editor dùng {{ 'product-apparel-1' | placeholder_svg_tag: 'placeholder-svg' }} + "Example product title" (cấm bịa dữ liệu/ảnh giả).`,
      `       * Toàn bộ text UI tĩnh viết tiếng Anh tự nhiên; chỉ dùng {{ '...' | t }} trong data-*-error/JS; cấm tiếng Việt cứng & nested key.`,
      `       * Nộp bài qua Gate kiểm định X-Ray --strict (KHÔNG tự ý báo xong bằng miệng):`,
      `         node scripts/clone_workflow_gate.mjs complete-group ${state.themeDir} --group ${group} --files "${files.join(',')}"`,
    ];
    console.log(promptLines.join('\n'));
    return;
  }

  if (cmd === 'complete-group') {
    if (state.gates.stage2_shared_core?.status !== 'passed') {
      throw new Error('Blocked: Coordinator must pass "stage2_shared_core" before Subagent groups can submit.');
    }
    const group = String(flags.group || '').trim();
    const filesRaw = String(flags.files || '').trim();
    const planned = state.plannedGroups?.[group];
    const files = filesRaw
      ? filesRaw.split(',').map((s) => path.basename(s.trim())).filter(Boolean)
      : (planned?.files || []);
    if (!group || files.length === 0) {
      throw new Error('Missing --group <name> or --files "a.liquid,b.liquid" (and group not found in plannedGroups)');
    }
    for (const f of files) {
      const full = path.join(absTheme, 'sections', f.endsWith('.liquid') ? f : f + '.liquid');
      if (!fs.existsSync(full)) throw new Error(`Section file not found: ${full}`);
    }
    runCmd('node', ['scripts/xray_theme_sections.mjs', state.themeDir, '--strict', '--files', files.join(',')]);

    state.stage2Groups[group] = {
      status: 'passed',
      files,
      verifiedAt: new Date().toISOString(),
    };
    saveState(absTheme, state);
    console.log(`✅ Subagent group "${group}" passed X-ray --strict (${files.length} files).`);
    return;
  }

  if (cmd === 'pass-gate') {
    const gate = String(flags.gate || '').trim();
    assertPrereqs(state, gate);
    const baseUrl = String(flags['base-url'] || state.baseUrl || '').trim();
    const routes = String(flags.routes || state.routes || '/').trim();
    const skipRuntime = Boolean(flags['skip-runtime']);
    const baselineDir = path.join(state.themeDir, '.cache', 'visual_baseline');
    const stage2BaselineDir = path.join(state.themeDir, '.cache', 'visual_baseline_stage2');

    if (gate === 'stage1_baseline') {
      verifyStage1Files(absTheme);
      if (!skipRuntime) {
        if (!baseUrl) throw new Error('Missing --base-url for Stage 1 visual/runtime baseline.');
        runCmd('node', ['scripts/verify_theme_visual_baseline.mjs', '--capture', '--base-url', baseUrl, '--routes', routes, '--out', baselineDir]);
        const rtArgs = ['scripts/verify_theme_runtime_gate.mjs', '--base-url', baseUrl, '--routes', routes];
        if (state.forbidTerms) rtArgs.push('--forbid-terms', state.forbidTerms);
        runCmd('node', rtArgs);
      }
    } else if (gate === 'stage2_shared_core') {
      runTsx('scripts/validateThemeLiquid.ts', [state.themeDir]);
      runCmd('node', ['scripts/xray_theme_sections.mjs', state.themeDir]);
    } else if (gate === 'stage2_aggregate') {
      const groupEntries = Object.entries(state.stage2Groups);
      if (groupEntries.length === 0) {
        throw new Error('No Stage 2 Subagent groups recorded. Run "complete-group" before "stage2_aggregate".');
      }
      if (state.plannedGroups && Object.keys(state.plannedGroups).length > 0) {
        const missingGroups = Object.keys(state.plannedGroups).filter((g) => state.stage2Groups[g]?.status !== 'passed');
        if (missingGroups.length) {
          throw new Error(`Planned Stage 2 groups not passed yet: ${missingGroups.join(', ')}`);
        }
      }
      const unpassed = groupEntries.filter(([, g]) => g.status !== 'passed').map(([k]) => k);
      if (unpassed.length) {
        throw new Error(`Stage 2 groups not passed yet: ${unpassed.join(', ')}`);
      }
      const covered = new Set();
      const duplicates = [];
      for (const [, g] of groupEntries) {
        for (const f of g.files || []) {
          const norm = f.endsWith('.liquid') ? f : f + '.liquid';
          if (covered.has(norm)) duplicates.push(norm);
          covered.add(norm);
        }
      }
      if (duplicates.length) {
        throw new Error(`Duplicate section files across Subagent groups: ${duplicates.join(', ')}`);
      }
      const allSections = listAllSectionFiles(absTheme);
      const uncovered = allSections.filter((f) => !covered.has(f));
      if (uncovered.length) {
        throw new Error(`Uncovered sections left outside Stage 2 groups (${uncovered.length}): ${uncovered.slice(0, 10).join(', ')}`);
      }
      runTsx('scripts/validateThemeLiquid.ts', [state.themeDir]);
      runCmd('node', ['scripts/xray_theme_sections.mjs', state.themeDir, '--strict']);
      runTsx('scripts/validateCloneDomLock.ts', [state.themeDir]);
      if (fs.existsSync(path.join(absTheme, '.cache', 'css_lock.json'))) {
        runCmd('node', ['scripts/css_lock.mjs', state.themeDir]);
      }
      if (!skipRuntime) {
        if (!baseUrl) throw new Error('Missing --base-url for Stage 2 runtime gate.');
        const rtArgs = ['scripts/verify_theme_runtime_gate.mjs', '--base-url', baseUrl, '--routes', routes];
        if (state.forbidTerms) rtArgs.push('--forbid-terms', state.forbidTerms);
        runCmd('node', rtArgs);
        runCmd('node', ['scripts/verify_theme_visual_baseline.mjs', '--capture', '--base-url', baseUrl, '--routes', routes, '--out', stage2BaselineDir]);
      }
    } else if (gate === 'stage3a_core_css') {
      runTsx('scripts/validateThemeLiquid.ts', [state.themeDir]);
      if (fs.existsSync(path.join(absTheme, '.cache', 'css_lock.json'))) {
        runCmd('node', ['scripts/css_lock.mjs', state.themeDir]);
      }
      if (!skipRuntime) {
        if (!baseUrl) throw new Error('Missing --base-url for Stage 3A baseline compare.');
        runCmd('node', ['scripts/verify_theme_visual_baseline.mjs', '--compare', '--base-url', baseUrl, '--routes', routes, '--out', stage2BaselineDir]);
        runCmd('node', ['scripts/verify_theme_runtime_gate.mjs', '--base-url', baseUrl, '--routes', routes]);
      }
    } else if (gate === 'stage3b_final') {
      runTsx('scripts/validateThemeLiquid.ts', [state.themeDir]);
      runTsx('scripts/validateThemeJs.ts', [state.themeDir]);
      runCmd('node', ['scripts/xray_theme_sections.mjs', state.themeDir, '--strict']);
      runTsx('scripts/validateCloneDomLock.ts', [state.themeDir]);
      if (fs.existsSync(path.join(absTheme, '.cache', 'css_lock.json'))) {
        runCmd('node', ['scripts/css_lock.mjs', state.themeDir]);
      }
      runTsx('scripts/validateThemeMultilingual.ts', [state.themeDir]);
      if (!skipRuntime) {
        if (!baseUrl) throw new Error('Missing --base-url for Stage 3B final gate.');
        const cmpArgs = ['scripts/verify_theme_visual_baseline.mjs', '--compare', '--base-url', baseUrl, '--routes', routes, '--out', stage2BaselineDir];
        const renamePlanPath = path.join(absTheme, '.cache', 'rename_classes_plan.json');
        if (fs.existsSync(renamePlanPath)) {
          cmpArgs.push('--class-map', renamePlanPath);
        }
        runCmd('node', cmpArgs);
        const rtArgs = ['scripts/verify_theme_runtime_gate.mjs', '--base-url', baseUrl, '--routes', routes];
        if (state.forbidTerms) rtArgs.push('--forbid-terms', state.forbidTerms);
        runCmd('node', rtArgs);
      }
    }

    state.baseUrl = baseUrl || state.baseUrl;
    state.routes = routes || state.routes;
    state.gates[gate] = { status: 'passed', verifiedAt: new Date().toISOString() };
    saveState(absTheme, state);
    console.log(`✅ Gate "${gate}" PASSED and recorded in workflow_state.json.`);
    return;
  }

  throw new Error(`Unknown command "${cmd}".`);
}

try {
  main();
} catch (err) {
  console.error(`❌ [WORKFLOW GATE BLOCKED] ${err?.message || err}`);
  process.exit(1);
}
