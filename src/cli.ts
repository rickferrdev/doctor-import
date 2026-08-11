#!/usr/bin/env node

import { parseArgs, styleText } from "node:util";
import packageJson from "../package.json" with { type: "json" };
import { diagnoseImport } from "./doctor-import.js";
import { ConsoleImportOutput } from "./output.js";

const args = parseArgs({
	allowPositionals: true,
	options: {
		help: {
			type: "boolean",
			default: false,
			short: "h",
		},
		version: {
			type: "boolean",
			default: false,
			short: "v",
		},
	},
});

const [importPath] = args.positionals;

if (args.values.version) {
	console.log(styleText("bold", `v${packageJson.version}`));
	process.exit(0);
}

if (!importPath || args.values.help) {
	console.log(
		`${styleText(["bold", "white"], "Usage:")} "doctor-import" ${styleText(["underline", "dim"], "[options]")} ${styleText(["underline", "white"], "<import-name>\n")}`,
	);

	console.log(styleText(["bold", "white"], "Options:"));
	console.log("\t-h, --help             Show help");
	console.log("\t-v, --version          Show version");
	process.exit(0);
}

diagnoseImport(importPath, { output: new ConsoleImportOutput() });
