import fs from "node:fs/promises";
import path from "node:path";
import brotliSize from "brotli-size";
import { type BuildResult, build } from "esbuild";
import { execa } from "execa";
import { gzipSize } from "gzip-size";
import type {
	APIPromise,
	DoctorImportOptions,
	DoctorImportOutput,
	DoctorImportResult,
} from "./types.js";
import { DoctorImportUtils } from "./utils.js";

export class DoctorImport {
	private utils: DoctorImportUtils = new DoctorImportUtils();
	private output: DoctorImportOutput;

	constructor(options: DoctorImportOptions = {}) {
		this.output = options.output ?? {};
	}

	async measure(importPath: string): APIPromise<DoctorImportResult, Error> {
		const normalizedImportPath = this.utils.normalizeImportPath(importPath);

		this.output.step?.(
			"setup",
			`Preparing everything for ${normalizedImportPath}...`,
		);

		const tmpdir = await this.utils.createTmpDir("doctor-import-");
		if (!tmpdir.ok) {
			this.output.error?.(
				"It wasn't possible to create a folder to install the package:",
				tmpdir.error,
			);
			return { ok: false, error: tmpdir.error };
		}

		const setup = await this.writeTemporaryPackageJson(tmpdir.data);
		if (!setup.ok) return setup;

		const install = await this.installPackage(
			tmpdir.data,
			normalizedImportPath,
		);
		if (!install.ok) return install;

		const builder = await this.bundleImport(tmpdir.data, normalizedImportPath);
		if (!builder.ok) return builder;

		const cleanup = await this.removeTemporaryFiles(tmpdir.data);
		if (!cleanup.ok) return cleanup;

		const outputFile = builder.data.outputFiles[0];
		if (!outputFile) {
			const error = new Error("error getting the builder's content");
			this.output.error?.(
				"It wasn't possible to read the generated bundle:",
				error,
			);
			return { ok: false, error };
		}

		this.output.step?.("measure", "Calculating bundle and gzip sizes...");
		const result = {
			importPath: normalizedImportPath,
			sizes: {
				raw: outputFile.contents.byteLength,
				gzip: await gzipSize(outputFile.text),
				brotli: await brotliSize(outputFile.text),
			},
		};

		this.output.success?.(result);

		return { ok: true, data: result };
	}

	private async writeTemporaryPackageJson(
		tmpdir: string,
	): APIPromise<void, Error> {
		const filePath = path.join(tmpdir, "package.json");
		this.output.step?.(
			"write-package",
			"Writing package.json inside the temporary folder...",
		);

		try {
			await fs.writeFile(filePath, JSON.stringify({ type: "module" }), {
				encoding: "utf-8",
				flush: true,
			});

			return { ok: true, data: undefined };
		} catch (error) {
			this.output.error?.(`Error writing to the file ${filePath}`, error);
			return {
				ok: false,
				error: new Error(
					`fatal error setting up the package.json ${error instanceof Error ? error.message : "unknown error"}`,
				),
			};
		}
	}

	private async installPackage(
		tmpdir: string,
		importPath: string,
	): APIPromise<void, Error> {
		this.output.step?.("install", `Searching for package ${importPath}...`);
		const common = await execa("npm", ["install", importPath], {
			cwd: tmpdir,
			reject: false,
		});

		if (common.failed) {
			this.output.error?.("Error installing the package:", common);
			return {
				ok: false,
				error: new Error(`error installing the package: ${common.message}`),
			};
		}

		return { ok: true, data: undefined };
	}

	private async bundleImport(
		tmpdir: string,
		importPath: string,
	): APIPromise<BuildResult<{ write: false }>, Error> {
		this.output.step?.("bundle", `Bundling ${importPath} with esbuild...`);

		try {
			const builder = await build({
				stdin: {
					contents: `import * as value from ${JSON.stringify(importPath)}`,
					resolveDir: tmpdir,
				},
				logLevel: "silent",
				write: false,
				bundle: true,
				platform: "browser",
				minify: true,
				outfile: path.join(importPath, "build.js"),
			});

			this.output.buildMessages?.("warning", builder.warnings);

			return { ok: true, data: builder };
		} catch (error) {
			if (this.utils.isBuildFailure(error)) {
				this.output.buildMessages?.("warning", error.warnings);
				this.output.buildMessages?.("error", error.errors);

				return {
					ok: false,
					error: new Error(`error building the import: ${error.message}`),
				};
			}

			this.output.error?.("Error building the import:", error);
			return {
				ok: false,
				error: new Error(
					`error building the import: ${error instanceof Error ? error.message : "unknown error"}`,
				),
			};
		}
	}

	private async removeTemporaryFiles(tmpdir: string): APIPromise<void, Error> {
		this.output.step?.("cleanup", "Removing temporary files...");

		try {
			await fs.rm(tmpdir, {
				force: true,
				recursive: true,
			});

			return { ok: true, data: undefined };
		} catch (error) {
			this.output.error?.("Error removing temporary files:", error);
			return {
				ok: false,
				error: new Error(
					`error removing temporary files: ${error instanceof Error ? error.message : "unknown error"}`,
				),
			};
		}
	}
}

export async function diagnoseImport(
	importPath: string,
	options?: DoctorImportOptions,
): APIPromise<DoctorImportResult, Error> {
	const instance = new DoctorImport(options);

	return await instance.measure(importPath);
}
