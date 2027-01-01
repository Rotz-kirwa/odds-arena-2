// Run "node scripts/export-icons.cjs" from frontend with Inkscape and ImageMagick.
const { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync } = require("node:fs");
const { execFileSync } = require("node:child_process");
const { tmpdir } = require("node:os");
const { join } = require("node:path");

const crest = readFileSync("public/brand/crest.svg", "utf8");
const tmp = mkdtempSync(join(tmpdir(), "arena-icons-"));
mkdirSync("public/icons", { recursive: true });
function render(svg, size, output) {
  const source = join(tmp, "icon.svg");
  writeFileSync(source, svg);
  execFileSync("inkscape", [source, "-w", String(size), "-o", output]);
}

try {
  // An opaque, full-bleed ground lets the OS choose the outer icon shape.
  for (const [size, padding, name] of [[180, 9, "apple-touch-icon"], [192, 8, "app-192"],
    [512, 8, "app-512"], [512, 19, "maskable-512"]]) {
    const icon = crest.replace("<defs>", `<rect width="100" height="100" fill="#050b09"/>
      <g transform="translate(${padding} ${padding}) scale(${1 - padding / 50})"><defs>`)
      .replace("</svg>", "</g></svg>");
    render(icon, size, `public/icons/${name}.png`);
  }

  // At 16px use only the OA letters and the lower chevron.
  const paths = crest.match(/<path [^>]+\/>/g);
  const favicon = crest.slice(0, crest.indexOf("<defs>")) +
    '<rect width="100" height="100" rx="21" fill="#050b09"/>\n' +
    '<g transform="translate(-12 -17) scale(1.27)">\n' +
    paths.slice(-3).join("\n").replaceAll("url(#turf)", "#38ed53") + "\n</g></svg>\n";
  writeFileSync("public/favicon.svg", favicon);
  const sizes = [16, 32, 48].map(size => {
    const out = size === 32 ? "public/icons/favicon-32.png" : join(tmp, size + ".png");
    render(favicon, size, out);
    return out;
  });
  execFileSync("convert", [...sizes, "public/favicon.ico"]);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
