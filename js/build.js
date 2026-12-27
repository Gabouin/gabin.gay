const fs = require('fs');
const path = require('path');
const { marked } = require('marked');

const rootDir = path.resolve(__dirname, '..');
const blogDir = path.join(rootDir, 'blog');

function getTitle(markdown, fallback) {
  const match = markdown.match(/^#\s+(.+)$/m);
  return match ? match[1].trim() : fallback;
}

function stripFirstH1(markdown) {
  return markdown.replace(/^#\s+.*\n+/, '');
}

function escapeHtml(s) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// The page around the text is in js/article-template.html
const template = fs.readFileSync(path.join(__dirname, 'article-template.html'), 'utf8');

function renderPostPage(title, html) {
  const text = html.replace(/<[^>]+>/g, '').trim().split(/\s+/).slice(0, 28).join(' ');
  return template
    .replaceAll('{{title}}', () => escapeHtml(title))
    .replaceAll('{{description}}', () => text.replace(/"/g, '&quot;'))
    .replace('{{content}}', () => html);
}

// One folder per article: blog/<name>/article.md becomes blog/<name>/index.html
const names = fs.readdirSync(blogDir)
  .filter((name) => fs.existsSync(path.join(blogDir, name, 'article.md')))
  .sort();

for (const name of names) {
  const markdown = fs.readFileSync(path.join(blogDir, name, 'article.md'), 'utf8');
  const title = getTitle(markdown, name);
  const body = stripFirstH1(markdown);
  const html = marked.parse(body, {
    breaks: true,
    gfm: true,
  });
  const outputPath = path.join(blogDir, name, 'index.html');
  fs.writeFileSync(outputPath, renderPostPage(title, html), 'utf8');
  console.log(`Generated ${path.relative(rootDir, outputPath)}`);
}

console.log(`Done. Generated ${names.length} article(s).`);
