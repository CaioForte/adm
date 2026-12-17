import { cp, copyFile, mkdir, rm } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const output = path.join(root, "dist");

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });

// Publicar somente os arquivos necessários ao painel e à página de checklist.
// Não copiar o Worker, migrações SQL, documentação ou arquivos de configuração.
for (const file of ["index.html", "checklist.html", "_redirects"]) {
  await copyFile(path.join(root, file), path.join(output, file));
}

for (const directory of ["css", "js", "assets"]) {
  await cp(path.join(root, directory), path.join(output, directory), {
    recursive: true
  });
}

console.log("Arquivos públicos do ADM preparados em ./dist");
