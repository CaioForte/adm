import { cp, copyFile, mkdir, rm } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const output = path.join(root, "dist");

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });

// Publicar os arquivos necessários ao painel, checklist e PWA de retirada de kits.
// O arquivo _headers define as proteções HTTP dos assets estáticos do Worker.
for (const file of ["index.html", "checklist.html", "_redirects", "_headers"]) {
  await copyFile(path.join(root, file), path.join(output, file));
}

for (const directory of ["css", "js", "assets", "retirada"]) {
  await cp(path.join(root, directory), path.join(output, directory), {
    recursive: true
  });
}

console.log("Arquivos públicos do ADM preparados em ./dist");
