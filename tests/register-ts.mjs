import { registerHooks } from "node:module";
import { existsSync, statSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, resolve } from "node:path";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function tryResolveTsFile(candidatePath) {
  if (existsSync(candidatePath) && statSync(candidatePath).isFile()) {
    return pathToFileURL(candidatePath).href;
  }
  const withTs = `${candidatePath}.ts`;
  if (existsSync(withTs) && statSync(withTs).isFile()) {
    return pathToFileURL(withTs).href;
  }
  const withIndexTs = resolve(candidatePath, "index.ts");
  if (existsSync(withIndexTs) && statSync(withIndexTs).isFile()) {
    return pathToFileURL(withIndexTs).href;
  }
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      const target = resolve(repoRoot, "src", specifier.slice(2));
      const resolved = tryResolveTsFile(target);
      if (resolved) {
        return { url: resolved, shortCircuit: true };
      }
    }

    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      context.parentURL?.startsWith("file://")
    ) {
      const parentDir = dirname(fileURLToPath(context.parentURL));
      const target = resolve(parentDir, specifier);
      const resolved = tryResolveTsFile(target);
      if (resolved) {
        return { url: resolved, shortCircuit: true };
      }
    }

    return nextResolve(specifier, context);
  },
});
