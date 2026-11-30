import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { portfolio } from "../src/config/portfolio";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outputDirectory = path.join(root, "backend", "data");
const outputFile = path.join(outputDirectory, "portfolio.json");

await mkdir(outputDirectory, { recursive: true });
await writeFile(outputFile, `${JSON.stringify(portfolio, null, 2)}\n`, "utf8");
console.log(`Exported canonical portfolio facts to ${outputFile}`);
