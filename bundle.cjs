const fs = require("node:fs");
const page = fs.readFileSync("index.html", "utf8");
let bundled = page;
for (const name of ["sticky-sweep.js", "examples.js", "lab.js"]) {
  const source = fs.readFileSync(name, "utf8");
  if (/<\/script/i.test(source)) throw new Error("Unexpected script boundary");
  const tag = '<script src="' + name + '"></script>';
  if (!bundled.includes(tag)) throw new Error("Could not inline " + name);
  bundled = bundled.replace(tag, () => "<script>\n" + source + "\n</script>");
}
fs.mkdirSync("dist", { recursive: true });
const license = fs.readFileSync("LICENSE", "utf8");
fs.writeFileSync("dist/sticky-sweep.html", bundled + "\n<!--\n" + license + "-->\n");
