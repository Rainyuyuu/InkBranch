import { build, transform } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'release', 'obsidian-inkbranch');
const TEST_VAULT_PLUGIN_DIR = path.join(ROOT, '测试', '.obsidian', 'plugins', 'inkbranch');
const TEST_VAULT_COMMUNITY_JSON = path.join(ROOT, '测试', '.obsidian', 'community-plugins.json');

/**
 * 将编译后的 CSS 安全包裹到 `.inkbranch-obsidian-root` 作用域下，
 * 避免污染 Obsidian 原生界面或 Maple 等第三方主题，同时压过 Obsidian 默认的 button/input 样式。
 */
function scopeCssForObsidian(rawCss, scope = '.inkbranch-obsidian-root') {
  // 1. 移除注释，简化解析
  const css = rawCss.replace(/\/\*[\s\S]*?\*\//g, '');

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

  function rewriteSingleSelector(sel) {
    let s = sel.trim();
    if (!s) return '';
    if (s.startsWith(scope)) return s;

    // 替换 :root / :host / html / body / #root 为作用域根选择器
    if (/^(:root|:host|html|body|#root)$/i.test(s)) {
      return scope;
    }

    // 处理 :root[data-theme="..."] 或 :root[data-font="..."] body
    s = s.replace(/:root\b/g, scope);
    s = s.replace(/:host\b/g, scope);
    s = s.replace(/\bhtml\b/g, scope);
    s = s.replace(/\bbody\b/g, scope);
    s = s.replace(/#root\b/g, scope);

    // 清理可能产生的重复 scope（如 `.inkbranch-obsidian-root .inkbranch-obsidian-root`）
    s = s.replace(new RegExp(`(${scope.replace('.', '\\.')})(\\s+${scope.replace('.', '\\.')})+`, 'g'), scope);

    if (s.startsWith(scope)) {
      return s;
    }

    // 处理伪元素如 ::backdrop / ::-webkit-scrollbar
    if (s.startsWith('::')) {
      return `${scope} *${s}, ${scope}${s}`;
    }

    return `${scope} ${s}`;
  }

  function processBlock(text) {
    let result = '';
    let i = 0;
    const n = text.length;

    while (i < n) {
      // 跳过空白
      while (i < n && /\s/.test(text[i])) i++;
      if (i >= n) break;

      // 找到下一个 `{` 或 `;`
      let start = i;
      let braceIdx = -1;
      let semiIdx = -1;
      let inStr = null;

      while (i < n) {
        const ch = text[i];
        if (inStr) {
          if (ch === '\\') {
            i += 2;
            continue;
          }
          if (ch === inStr) inStr = null;
        } else {
          if (ch === '"' || ch === "'") inStr = ch;
          else if (ch === '{') {
            braceIdx = i;
            break;
          } else if (ch === ';') {
            semiIdx = i;
            break;
          }
        }
        i++;
      }

      if (semiIdx !== -1) {
        // 跳过纯声明型的 `@layer properties, theme, base, components, utilities;`（因为我们会展开层以压过 Obsidian 非分层全局样式）
        const stmt = text.slice(start, semiIdx + 1).trim();
        if (!/^@layer\b/i.test(stmt)) {
          result += stmt + '\n';
        }
        i = semiIdx + 1;
        continue;
      }

      if (braceIdx === -1) break;

      const prelude = text.slice(start, braceIdx).trim();

      // 找到配对的 `}`
      let depth = 1;
      let j = braceIdx + 1;
      inStr = null;
      while (j < n && depth > 0) {
        const ch = text[j];
        if (inStr) {
          if (ch === '\\') {
            j += 2;
            continue;
          }
          if (ch === inStr) inStr = null;
        } else {
          if (ch === '"' || ch === "'") inStr = ch;
          else if (ch === '{') depth++;
          else if (ch === '}') depth--;
        }
        j++;
      }

      const inner = text.slice(braceIdx + 1, j - 1);
      i = j;

      if (prelude.startsWith('@')) {
        const lower = prelude.toLowerCase();
        // @keyframes / @font-face / @property 内部不需要加前缀
        if (
          lower.startsWith('@keyframes') ||
          lower.startsWith('@-webkit-keyframes') ||
          lower.startsWith('@font-face') ||
          lower.startsWith('@property')
        ) {
          result += `${prelude} {${inner}}\n`;
        } else if (lower.startsWith('@layer')) {
          // 展开 @layer（保持原有顺序：theme -> base -> utilities），使作用域内工具类能正确压过 Obsidian 原生非分层样式
          const layerName = lower.replace(/^@layer\s+/, '').trim();
          result += processBlock(inner);
          if (layerName === 'base') {
            result += obsidianBaseNeutralizer;
          }
        } else if (
          lower.startsWith('@media') ||
          lower.startsWith('@supports') ||
          lower.startsWith('@container')
        ) {
          result += `${prelude} {\n${processBlock(inner)}}\n`;
        } else {
          result += `${prelude} {${inner}}\n`;
        }
      } else {
        const scopedSelectors = splitTopLevelSelectors(prelude)
          .map(rewriteSingleSelector)
          .filter(Boolean);
        if (scopedSelectors.length > 0) {
          result += `${scopedSelectors.join(', ')} {${inner}}\n`;
        }
      }
    }

    return result;
  }

  // 注入在 base 之后、utilities 之前：中和 Obsidian 原生 button/input/select 样式，同时让 Tailwind 工具类（如 .px-3/.text-white）正常生效
  const obsidianBaseNeutralizer = `
/* === InkBranch Obsidian Base Neutralizer (before utilities) === */
.workspace-leaf-content .inkbranch-obsidian-leaf-content,
.inkbranch-obsidian-leaf-content {
  padding: 0;
  margin: 0;
  overflow: hidden;
  height: 100%;
  width: 100%;
  display: flex;
  flex-direction: column;
}

${scope} {
  contain: layout style;
  transform: translateZ(0);
  position: relative;
  width: 100%;
  height: 100%;
  flex: 1 1 auto;
  overflow: hidden;
  background-color: var(--bg-shell);
  color: var(--text-ink);
  font-size: var(--font-size-base, 14px);
  line-height: 1.5;
  text-align: left;
  box-sizing: border-box;
}

${scope} *,
${scope} *::before,
${scope} *::after {
  box-sizing: border-box;
}

${scope} button {
  display: inline-block;
  align-items: normal;
  justify-content: normal;
  white-space: normal;
  box-shadow: none;
  height: auto;
  min-height: 0;
  min-width: 0;
  padding: 0;
  margin: 0;
  letter-spacing: normal;
  font-family: inherit;
  font-size: inherit;
  font-weight: inherit;
  line-height: inherit;
  border: 0 solid transparent;
  border-radius: 0;
  background-color: transparent;
  color: inherit;
}

${scope} input:not([type="checkbox"]):not([type="radio"]),
${scope} textarea,
${scope} select {
  height: auto;
  min-height: 0;
  box-shadow: none;
  font-family: inherit;
}

${scope} input[type="checkbox"] {
  margin: 0;
  padding: 0;
  appearance: auto;
  -webkit-appearance: checkbox;
}

${scope} h1,
${scope} h2,
${scope} h3,
${scope} h4,
${scope} p {
  margin-top: 0;
  margin-bottom: 0;
}
`;

  const scopedBody = processBlock(css).replace(
    /\[hidden\]:where\(:not\(\[hidden=['"]?until-found['"]?\]\)\)\s*\{\s*display\s*:\s*none\s*!important\s*;?\s*\}/g,
    '[hidden]:not([hidden="until-found"]) { display: none; }'
  );
  return scopedBody;
}

async function run() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  // 1. 打包 Obsidian 插件主入口（纯浏览器/跨端 JS，绝不包含 Node 内置模块，桌面+手机通用）
  await build({
    entryPoints: [path.join(ROOT, 'obsidian', 'main.tsx')],
    bundle: true,
    platform: 'browser',
    format: 'cjs',
    target: 'es2020',
    jsx: 'automatic',
    external: ['obsidian'],
    define: {
      'process.env.NODE_ENV': '"production"',
    },
    minify: true,
    outfile: path.join(OUT_DIR, 'main.js'),
  });

  // 追加 Obsidian 官方 /* nosourcemap */ 尾部标记（无尾部换行），避免加载器在每次启动时对 2MB+ 单行 main.js 执行耗时的 sourcemap 扫描/剥离
  const mainJsPath = path.join(OUT_DIR, 'main.js');
  const rawMainJs = fs.readFileSync(mainJsPath, 'utf8').trimEnd();
  fs.writeFileSync(
    mainJsPath,
    rawMainJs.endsWith('/* nosourcemap */') ? rawMainJs : `${rawMainJs}\n\n/* nosourcemap */`,
    'utf8'
  );

  // 2. 读取最新 Vite 编译出的 CSS 并生成作用域隔离后的 styles.css
  const assetsDir = path.join(ROOT, 'dist', 'assets');
  if (!fs.existsSync(assetsDir)) {
    throw new Error('未找到 dist/assets，请先运行 npm run build:web');
  }
  const cssFile = fs.readdirSync(assetsDir).find((f) => f.endsWith('.css'));
  if (!cssFile) {
    throw new Error('dist/assets 下未找到编译后的 CSS 文件');
  }
  const rawCss = fs.readFileSync(path.join(assetsDir, cssFile), 'utf8');
  const scopedCss = scopeCssForObsidian(rawCss);
  const { code: minifiedCss } = await transform(scopedCss, {
    loader: 'css',
    minify: true,
  });
  fs.writeFileSync(path.join(OUT_DIR, 'styles.css'), minifiedCss, 'utf8');

  // 3. 复制根目录 manifest.json（Obsidian 官方社区插件商店要求位于仓库根目录）
  const rootManifestPath = path.join(ROOT, 'manifest.json');
  if (!fs.existsSync(rootManifestPath)) {
    throw new Error('未找到根目录 manifest.json');
  }
  fs.copyFileSync(rootManifestPath, path.join(OUT_DIR, 'manifest.json'));

  const mainSizeKb = (fs.statSync(path.join(OUT_DIR, 'main.js')).size / 1024).toFixed(1);
  const cssSizeKb = (fs.statSync(path.join(OUT_DIR, 'styles.css')).size / 1024).toFixed(1);
  console.log(`Built Obsidian plugin -> release/obsidian-inkbranch/ (main.js ${mainSizeKb} KB, styles.css ${cssSizeKb} KB)`);

  // 4. 自动同步安装到工作区内的测试 Vault（测试/.obsidian/plugins/inkbranch/）
  if (fs.existsSync(path.join(ROOT, '测试', '.obsidian'))) {
    fs.mkdirSync(TEST_VAULT_PLUGIN_DIR, { recursive: true });
    for (const file of ['manifest.json', 'main.js', 'styles.css']) {
      fs.copyFileSync(path.join(OUT_DIR, file), path.join(TEST_VAULT_PLUGIN_DIR, file));
    }

    // 将 inkbranch 自动加入 community-plugins.json（保留已有插件）
    if (fs.existsSync(TEST_VAULT_COMMUNITY_JSON)) {
      try {
        const list = JSON.parse(fs.readFileSync(TEST_VAULT_COMMUNITY_JSON, 'utf8'));
        if (Array.isArray(list) && !list.includes('inkbranch')) {
          list.push('inkbranch');
          fs.writeFileSync(TEST_VAULT_COMMUNITY_JSON, JSON.stringify(list, null, 2) + '\n', 'utf8');
        }
      } catch {
        // ignore
      }
    }
    console.log(`Installed & enabled plugin in test vault -> 测试/.obsidian/plugins/inkbranch/`);
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
