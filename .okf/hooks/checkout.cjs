// Repository hooks only. Node would otherwise search ancestor node_modules
// when a linked checkout is missing even a single dependency.
const fs = require("node:fs");
const path = require("node:path");
const root = fs.realpathSync(process.cwd());

function local(file) {
  const target = path.join(root, file);
  if (fs.realpathSync(target) !== target) throw new Error(`Linked checkout file: ${file}`);
  return target;
}

try {
  local("node/cli.mjs");
  local("src/node/cli.mjs");
  // A linked core.mjs also moves the asset root derived from import.meta.url.
  for (const file of fs.readdirSync(path.join(root, "src/node"))) {
    if (file.endsWith(".mjs")) local(`src/node/${file}`);
  }
  local("src/okf_devkit/defaults.yml");
  for (const file of ["page.html", "docs.css", "docs.js"]) local(`src/okf_devkit/assets/${file}`);

  const lock = JSON.parse(fs.readFileSync(local("package-lock.json"), "utf8"));
  // These locations win over the root install and survive npm ci at the root.
  for (const dir of ["src/node/node_modules", "src/node_modules"]) {
    for (const name of Object.keys(lock.packages[""].dependencies)) {
      if (fs.lstatSync(path.join(root, dir, name), { throwIfNoEntry: false })) {
        throw new Error(`Unexpected dependency at ${dir}/${name}`);
      }
    }
  }
  for (const name of Object.keys(lock.packages)) {
    if (name.startsWith("node_modules/")) local(`${name}/package.json`);
  }
} catch (error) {
  console.error(`okf-devkit: ${error.message}. Check this checkout and run npm ci --ignore-scripts.`);
  process.exit(1);
}
