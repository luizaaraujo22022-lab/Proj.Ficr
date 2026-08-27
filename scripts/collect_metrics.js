const fs = require("fs");
const path = require("path");
const cheerio = require("cheerio");
const css = require("css");

const squadPath = process.argv[2];
const outFile = process.argv[3];

if (!squadPath || !outFile) {
  console.error("Uso: node scripts/collect_metrics.js <caminho_squad> <arquivo_saida.json>");
  process.exit(1);
}

if (!fs.existsSync(squadPath)) {
  console.error(`Diretório não encontrado: ${squadPath}`);
  process.exit(1);
}

const squadName = path.basename(squadPath);
const result = {
  squad: squadName,
  timestamp: new Date().toISOString(),
  pages: {}
};

function analyzeHTML(filePath) {
  try {
    const html = fs.readFileSync(filePath, "utf8");
    const stat = fs.statSync(filePath);
    const $ = cheerio.load(html);
    const depths = $("*").map((_, element) => $(element).parents().length).get();

    return {
      file_size_html: stat.size,
      num_elements: $("*").length,
      dom_depth_max: depths.length ? Math.max(...depths) : 0,
      imgs_sem_alt: $("img:not([alt])").length
    };
  } catch (err) {
    console.error(`Erro ao analisar HTML (${filePath}):`, err.message);
    return { file_size_html: 0, num_elements: 0, dom_depth_max: 0, imgs_sem_alt: 0 };
  }
}

function extractSelectorsAndRules(rules) {
  let selectors = [];
  if (!rules || !Array.isArray(rules)) return selectors;

  rules.forEach(rule => {
    if (rule.selectors) {
      selectors.push(...rule.selectors);
    } else if (rule.rules) {
      // Trata blocos @media, @supports, etc.
      selectors.push(...extractSelectorsAndRules(rule.rules));
    }
  });

  return selectors;
}

function analyzeCSS(filePath) {
  try {
    const cssText = fs.readFileSync(filePath, "utf8");
    const stat = fs.statSync(filePath);
    const ast = css.parse(cssText, { silent: true });

    if (ast.stylesheet.parsingErrors && ast.stylesheet.parsingErrors.length > 0) {
      console.warn(`[AVISO] Erros de sintaxe CSS encontrados em ${filePath}: ${ast.stylesheet.parsingErrors.length}`);
    }

    const selectors = extractSelectorsAndRules(ast.stylesheet.rules);
    const specificity = selectors.map(sel => {
      // Limpa combinadores e espaços extras
      return sel.replace(/[>+~]/g, " ").trim().split(/\s+/).length;
    });

    return {
      file_size_css: stat.size,
      num_selectors: selectors.length,
      max_specificity: specificity.length ? Math.max(...specificity) : 0,
      duplicated_selectors: selectors.length - new Set(selectors).size,
      css_syntax_errors: ast.stylesheet.parsingErrors ? ast.stylesheet.parsingErrors.length : 0
    };
  } catch (err) {
    console.error(`Erro ao analisar CSS (${filePath}):`, err.message);
    return { file_size_css: 0, num_selectors: 0, max_specificity: 0, duplicated_selectors: 0, css_syntax_errors: 1 };
  }
}

fs.readdirSync(squadPath)
  .filter(file => file.endsWith(".html"))
  .forEach(htmlFile => {
    const page = path.basename(htmlFile, ".html");
    const cssFile = path.join(squadPath, "styles", `${page}.css`);

    const pageMetrics = analyzeHTML(path.join(squadPath, htmlFile));

    if (fs.existsSync(cssFile)) {
      Object.assign(pageMetrics, analyzeCSS(cssFile));
    }

    result.pages[page] = pageMetrics;
  });

fs.writeFileSync(outFile, JSON.stringify(result, null, 2));
console.log(`✅ Métricas salvas com sucesso em: ${outFile}`);
