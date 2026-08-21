const fs = require("fs");
const path = require("path");
const cheerio = require("cheerio");
const css = require("css");

const squadPath = process.argv[2];
const outFile = process.argv[3];

const result = { pages: {} };

function analyzeHTML(filePath) {
  /** Retorna métricas estruturais de um arquivo HTML. */
  const html = fs.readFileSync(filePath, "utf8");
  const $ = cheerio.load(html);
  const depths = $("*").map((_, element) => $(element).parents().length).get();

  return {
    file_size_html: html.length,
    num_elements: $("*").length,
    dom_depth_max: depths.length ? Math.max(...depths) : 0,
    imgs_sem_alt: $("img:not([alt])").length
  };
}

function analyzeCSS(filePath) {
  /** Retorna métricas de seletores de um arquivo CSS. */
  const cssText = fs.readFileSync(filePath, "utf8");
  const ast = css.parse(cssText);

  let selectors = [];
  let specificity = [];

  ast.stylesheet.rules.forEach(rule => {
    if (rule.selectors) {
      selectors.push(...rule.selectors);
      rule.selectors.forEach(sel => specificity.push(sel.split(" ").length));
    }
  });

  return {
    file_size_css: cssText.length,
    num_selectors: selectors.length,
    max_specificity: specificity.length ? Math.max(...specificity) : 0,
    duplicated_selectors: selectors.length - new Set(selectors).size
  };
}

/** Analisa as páginas HTML da raiz da squad e seus CSS correspondentes. */
fs.readdirSync(squadPath)
  .filter(file => file.endsWith(".html"))
  .forEach(htmlFile => {
  const page = path.basename(htmlFile, ".html");
  const cssFile = path.join(squadPath, "styles", `${page}.css`);

  const pageMetrics = {};
  Object.assign(pageMetrics, analyzeHTML(path.join(squadPath, htmlFile)));

  if (fs.existsSync(cssFile)) {
    Object.assign(pageMetrics, analyzeCSS(cssFile));
  }

  result.pages[page] = pageMetrics;
  });

fs.writeFileSync(outFile, JSON.stringify(result, null, 2));
