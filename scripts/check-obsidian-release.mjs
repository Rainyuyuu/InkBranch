import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'release', 'obsidian-inkbranch');

const errors = [];
const warnings = [];
const passed = [];

function pass(msg) {
  passed.push(msg);
}
function fail(msg) {
  errors.push(msg);
}
function warn(msg) {
  warnings.push(msg);
}

// 1. Required root files
for (const reqFile of ['manifest.json', 'versions.json', 'LICENSE', 'README.md']) {
  if (fs.existsSync(path.join(ROOT, reqFile))) {
    pass(`根目录存在 ${reqFile}`);
  } else {
    fail(`缺少根目录必备文件：${reqFile}`);
  }
}

// 2. Validate manifest.json against Obsidian Community Plugin guidelines
const ALLOWED_MANIFEST_KEYS = new Set([
  'id',
  'name',
  'version',
  'minAppVersion',
  'description',
  'author',
  'authorUrl',
  'fundingUrl',
  'isDesktopOnly',
]);

let manifest = null;
try {
  manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
} catch (err) {
  fail(`manifest.json 解析失败：${err.message}`);
}

if (manifest) {
  const unknownKeys = Object.keys(manifest).filter((k) => !ALLOWED_MANIFEST_KEYS.has(k));
  if (unknownKeys.length > 0) {
    fail(`manifest.json 包含未识别字段：${unknownKeys.join(', ')}`);
  } else {
    pass('manifest.json 字段集合合法');
  }

  // id checks
  if (typeof manifest.id !== 'string' || !/^[a-z0-9-]+$/.test(manifest.id)) {
    fail(`manifest.id 只能包含小写字母、数字和连字符，当前：${manifest.id}`);
  } else if (/obsidian/i.test(manifest.id) || /plugin$/i.test(manifest.id)) {
    fail(`manifest.id 不能包含 "obsidian" 或以 "plugin" 结尾，当前：${manifest.id}`);
  } else {
    pass(`manifest.id 合规 (${manifest.id})`);
  }

  // name checks (Basic Latin only, no Obsidian/Plugin)
  if (typeof manifest.name !== 'string' || !/^[\x20-\x7E]+$/.test(manifest.name)) {
    fail(`manifest.name 必须仅使用基础拉丁字符（英文/ASCII），当前：${manifest.name}`);
  } else if (/(obsidian|obsi|sidian|plugin)/i.test(manifest.name)) {
    fail(`manifest.name 不能包含 Obsidian/Plugin 相关词，当前：${manifest.name}`);
  } else {
    pass(`manifest.name 合规 (${manifest.name})`);
  }

  // description checks
  const desc = String(manifest.description ?? '');
  if (desc.length < 10 || desc.length > 250) {
    fail(`manifest.description 长度需在 10~250 字符之间，当前：${desc.length}`);
  } else if (!/[.!?]$/.test(desc)) {
    fail(`manifest.description 必须以英文标点 . ! ? 结尾`);
  } else if (/obsidian/i.test(desc)) {
    fail(`manifest.description 不应包含 "Obsidian"`);
  } else if (/^this\s+(is\s+a\s+)?plugin/i.test(desc)) {
    fail(`manifest.description 不应以 "This plugin..." 开头`);
  } else if (/[\u200B-\u200D\uFEFF\u00AD]/.test(desc)) {
    fail(`manifest.description 包含隐藏控制字符`);
  } else {
    pass(`manifest.description 合规 (${desc.length} chars)`);
  }

  // version & versions.json & package.json sync
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const versions = JSON.parse(fs.readFileSync(path.join(ROOT, 'versions.json'), 'utf8'));
  if (manifest.version !== pkg.version) {
    fail(`manifest.version (${manifest.version}) 与 package.json version (${pkg.version}) 不一致`);
  } else if (versions[manifest.version] !== manifest.minAppVersion) {
    fail(
      `versions.json["${manifest.version}"] (${versions[manifest.version]}) 与 manifest.minAppVersion (${manifest.minAppVersion}) 不一致`
    );
  } else {
    pass(`版本一致：v${manifest.version} -> minAppVersion ${manifest.minAppVersion}`);
  }

  if (!manifest.author || manifest.author === 'InkBranch Author') {
    warn('manifest.json 的 "author" 目前是占位符 "InkBranch Author"，推送到 GitHub 前请改为你的真实昵称并补充 "authorUrl"');
  } else {
    pass(`manifest.author 已配置 (${manifest.author})`);
  }
}

// 3. Audit obsidian/main.tsx source against Obsidian Review Bot rules
const mainTsxPath = path.join(ROOT, 'obsidian', 'main.tsx');
const mainTsx = fs.readFileSync(mainTsxPath, 'utf8');

if (/detachLeavesOfType\s*\(/.test(mainTsx)) {
  fail('obsidian/main.tsx 不应调用 detachLeavesOfType（官方规范禁止在卸载时重置用户布局）');
} else {
  pass('obsidian/main.tsx 未调用 detachLeavesOfType');
}

if (/\bactiveLeaf\b/.test(mainTsx)) {
  fail('obsidian/main.tsx 使用了已废弃的 workspace.activeLeaf，请改用 getActiveViewOfType');
} else {
  pass('obsidian/main.tsx 未使用已废弃的 workspace.activeLeaf');
}

const cmdIdMatches = [...mainTsx.matchAll(/addCommand\s*\(\s*\{[\s\S]*?id\s*:\s*['"`]([^'"`]+)['"`]/g)];
const badCmdIds = cmdIdMatches
  .map((m) => m[1])
  .filter((id) => manifest && id.toLowerCase().includes(manifest.id.toLowerCase()));
if (badCmdIds.length > 0) {
  fail(`addCommand 的 id 不应重复包含插件 id (${manifest?.id})：${badCmdIds.join(', ')}`);
} else {
  pass(`命令 ID 合规 (${cmdIdMatches.map((m) => m[1]).join(', ')})`);
}

if (/window\.inkbranch(API|Inspirations|Obsidian)\s*=/.test(mainTsx)) {
  fail('obsidian/main.tsx 不应向全局 window 挂载自定义属性');
} else {
  pass('obsidian/main.tsx 未污染全局 window 属性');
}

// Guard against stray direct window.inkbranch* reads outside src/lib/hostBridge.ts
const strayWindowReads = [];
function scanWindowReads(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) scanWindowReads(full);
    else if (/\.(ts|tsx)$/.test(entry.name)) {
      const rel = path.relative(ROOT, full).replace(/\\/g, '/');
      if (rel === 'src/lib/hostBridge.ts') continue;
      const content = fs.readFileSync(full, 'utf8');
      if (/window\.inkbranch(API|Inspirations|Obsidian)\b/.test(content)) {
        strayWindowReads.push(rel);
      }
    }
  }
}
scanWindowReads(path.join(ROOT, 'src'));
scanWindowReads(path.join(ROOT, 'obsidian'));
if (strayWindowReads.length > 0) {
  fail(`存在绕过 hostBridge 直接读取 window.inkbranch* 的文件：${strayWindowReads.join(', ')}`);
} else {
  pass('全部组件统一通过 hostBridge 检测 Obsidian 宿主（无漏网 window.inkbranch*）');
}

if (/\.style\./.test(mainTsx)) {
  fail('obsidian/main.tsx 含有内联 .style.* 操作，请改用 CSS 类');
} else {
  pass('obsidian/main.tsx 零内联 DOM style 操作');
}

// 3b. Hardened source-level compliance audits across src/ and obsidian/
function collectTsFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectTsFiles(full, out);
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

function stripTsComments(content) {
  return content
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:\\])\/\/.*$/gm, '$1');
}

const srcFiles = collectTsFiles(path.join(ROOT, 'src'));
const obsidianFiles = collectTsFiles(path.join(ROOT, 'obsidian'));
const allSourceFiles = [...srcFiles, ...obsidianFiles];

const badWindowAssigns = [];
const badDomHtmlWrites = [];
const badDirectLocalStorage = [];
const badNativeDialogs = [];
const badEslintDirectives = [];
const badStaticStyleAssigns = [];

for (const full of allSourceFiles) {
  const rel = path.relative(ROOT, full).replace(/\\/g, '/');
  const rawContent = fs.readFileSync(full, 'utf8');
  const code = stripTsComments(rawContent);

  if (/\/\/\s*eslint-disable(?:-next-line|-line)?\b(?![^\n]*--)/.test(rawContent)) {
    badEslintDirectives.push(rel);
  }

  if (/\.\s*style\s*\.\s*[A-Za-z_$][A-Za-z0-9_$]*\s*=\s*['"`]/.test(code)) {
    badStaticStyleAssigns.push(rel);
  }

  if (
    /\bwindow\.__INKBRANCH_[A-Za-z0-9_]*\s*=|\b__INKBRANCH_[A-Za-z0-9_]*\s*=|\bwindow\.inkbranch[A-Za-z0-9_]*\s*=/.test(
      code
    )
  ) {
    badWindowAssigns.push(rel);
  }

  if (/\.(?:innerHTML|outerHTML)\b|\bdocument\.write\s*\(/.test(code)) {
    badDomHtmlWrites.push(rel);
  }

  if (
    rel.startsWith('src/') &&
    (/\bwindow\.localStorage\b/.test(code) || /(?<![.\w$])localStorage\s*(?:\.|\[)/.test(code))
  ) {
    badDirectLocalStorage.push(rel);
  }

  if (
    /\b(?:window|globalThis)\.(?:alert|confirm|prompt)\s*\(/.test(code) ||
    /(?<![.\w$])(?:alert|prompt)\s*\(/.test(code) ||
    /(?<![.\w$])confirm\s*\(\s*['"`]/.test(code)
  ) {
    badNativeDialogs.push(rel);
  }
}

if (badWindowAssigns.length > 0) {
  fail(`存在向全局 window.__INKBRANCH_* / window.inkbranch* 赋值的文件：${badWindowAssigns.join(', ')}`);
} else {
  pass('src/ 与 obsidian/ 零全局 window.__INKBRANCH_* / window.inkbranch* 赋值');
}

if (badDomHtmlWrites.length > 0) {
  fail(`存在禁止的 .innerHTML / .outerHTML / document.write( 调用：${badDomHtmlWrites.join(', ')}`);
} else {
  pass('src/ 与 obsidian/ 零 .innerHTML / .outerHTML / document.write(');
}

if (badDirectLocalStorage.length > 0) {
  fail(`存在直接访问 localStorage 的文件（请改用 src/lib/storage.ts）：${badDirectLocalStorage.join(', ')}`);
} else {
  pass('src/ 全部通过 storage.ts 访问本地存储（零直接 localStorage 调用）');
}

if (badNativeDialogs.length > 0) {
  fail(`存在原生浏览器弹窗 alert/confirm/prompt 调用（请改用 useConfirm / notify）：${badNativeDialogs.join(', ')}`);
} else {
  pass('src/ 与 obsidian/ 零原生 alert / confirm / prompt 弹窗调用');
}

if (badEslintDirectives.length > 0) {
  fail(`存在缺少说明（-- 原因）的 eslint-disable 注释：${badEslintDirectives.join(', ')}`);
} else {
  pass('src/ 与 obsidian/ 零无说明 eslint-disable 指令注释');
}

if (badStaticStyleAssigns.length > 0) {
  fail(`存在直接给 element.style.* 赋静态字符串的文件（请改用 CSS 类或 setProperty）：${badStaticStyleAssigns.join(', ')}`);
} else {
  pass('src/ 与 obsidian/ 零静态 element.style.* 直接赋值');
}

// 4. Audit built bundle (main.js & styles.css)
const builtMainPath = path.join(OUT_DIR, 'main.js');
const builtCssPath = path.join(OUT_DIR, 'styles.css');
const builtManifestPath = path.join(OUT_DIR, 'manifest.json');

if (!fs.existsSync(builtMainPath) || !fs.existsSync(builtCssPath) || !fs.existsSync(builtManifestPath)) {
  fail('缺少构建产物，请先运行 npm run build:obsidian');
} else {
  const builtMain = fs.readFileSync(builtMainPath, 'utf8');
  const requires = [...new Set([...builtMain.matchAll(/\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g)].map((m) => m[1]))];
  const badRequires = requires.filter((r) => r !== 'obsidian');
  if (badRequires.length > 0) {
    fail(`main.js 含有非 obsidian 外部 require（手机端将崩溃）：${badRequires.join(', ')}`);
  } else {
    pass(`main.js 外部依赖纯净：仅 [${requires.join(', ')}]（iOS/Android 跨端安全）`);
  }

  // Verify zero dynamic <script> element creation in bundled main.js (Obsidian automated scanner Error)
  if (/createElement\s*\(\s*['"]script['"]\s*\)/i.test(builtMain)) {
    fail('main.js 包含运行时 createElement("script")（会被 Obsidian 自动审核判定为代码混淆错误）');
  } else {
    pass('main.js 零运行时 createElement("script")');
  }

  // Verify zero eval() / new Function() in bundled main.js
  if (/\beval\s*\(|\bnew\s+Function\s*\(/.test(builtMain)) {
    fail('main.js 包含 eval() 或 new Function()（违反 Obsidian 插件安全审查规范）');
  } else {
    pass('main.js 零 eval() / new Function()');
  }

  // Verify trailing /* nosourcemap */ marker (no trailing newline) so Obsidian skips slow pre-eval sourcemap scanning
  if (!builtMain.endsWith('/* nosourcemap */')) {
    fail('main.js 缺少尾部 /* nosourcemap */ 标记（无尾部换行），可能导致本地安装时启动额外卡顿 ~1.4s');
  } else {
    pass('main.js 尾部已含 /* nosourcemap */ 标记（启动免 sourcemap 扫描）');
  }

  // Verify zero innerHTML / eval in bundled obsidian plugin code
  const builtCss = fs.readFileSync(builtCssPath, 'utf8');
  if (/@layer\b/i.test(builtCss)) {
    fail('styles.css 存在残留 @layer 声明，可能被 Obsidian 默认样式覆盖');
  } else {
    pass('styles.css 已完整展开 @layer，无层级覆盖隐患');
  }

  if (/!important\b/i.test(builtCss)) {
    fail('styles.css 包含 !important（违反 Obsidian CSS 审查建议，请改用更高选择器权重或 CSS 变量）');
  } else {
    pass('styles.css 零 !important 声明');
  }

  // Verify every top-level CSS selector is strictly scoped (paren/bracket-aware)
  function splitTopLevelSelectors(selectorText) {
    const out = [];
    let cur = '';
    let depthParen = 0;
    let depthBracket = 0;
    for (let i = 0; i < selectorText.length; i++) {
      const ch = selectorText[i];
      if (ch === '(') depthParen++;
      else if (ch === ')') depthParen = Math.max(0, depthParen - 1);
      else if (ch === '[') depthBracket++;
      else if (ch === ']') depthBracket = Math.max(0, depthBracket - 1);
      if (ch === ',' && depthParen === 0 && depthBracket === 0) {
        if (cur.trim()) out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  }

  const strippedCss = builtCss
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/@(keyframes|-webkit-keyframes|font-face|property)[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/gi, '')
    .replace(/@(media|supports|container)[^{]*\{/gi, '')
    .replace(/\}/g, '\n}\n');
  const leaked = [];
  for (const match of strippedCss.matchAll(/(?:^|[}\n;])\s*([^{}@;][^{}]*?)\s*\{/g)) {
    const selList = splitTopLevelSelectors(match[1]);
    for (const sel of selList) {
      if (
        !sel.startsWith('.inkbranch-obsidian-root') &&
        !sel.startsWith('.inkbranch-obsidian-leaf-content') &&
        !sel.startsWith('.workspace-leaf-content .inkbranch-obsidian-leaf-content')
      ) {
        leaked.push(sel);
      }
    }
  }
  if (leaked.length > 0) {
    fail(`styles.css 存在未隔离的全局选择器泄漏（前 5 个）：${leaked.slice(0, 5).join(' | ')}`);
  } else {
    pass('styles.css 100% 作用域隔离（0 全局选择器泄漏）');
  }
}

// 5. Verify .gitignore excludes local test vault
const gitignore = fs.existsSync(path.join(ROOT, '.gitignore'))
  ? fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8')
  : '';
if (/^测试\/$/m.test(gitignore)) {
  pass('.gitignore 已排除个人测试库「测试/」');
} else {
  fail('.gitignore 未排除「测试/」，存在泄露本地测试库风险');
}

// Print report
console.log('\n=== InkBranch Obsidian 商店上架合规体检报告 ===\n');
for (const p of passed) console.log(`  [PASS] ${p}`);
for (const w of warnings) console.log(`  [WARN] ${w}`);
for (const e of errors) console.error(`  [FAIL] ${e}`);
console.log(`\n统计：${passed.length} 项通过，${warnings.length} 项提醒，${errors.length} 项失败\n`);

if (errors.length > 0) {
  process.exit(1);
}
