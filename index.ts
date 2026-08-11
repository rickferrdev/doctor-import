import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import brotliSize from "brotli-size";
import chalk from "chalk";
import cliSpinners from "cli-spinners";
import type { BuildFailure, BuildResult, Message } from "esbuild";
import { build } from "esbuild";
import { execa } from "execa";
import { gzipSize } from "gzip-size";
import ora, { type Ora } from "ora";
import prettyBytes from "pretty-bytes";

type DoctorImportReturns = {
	importPath: string;
	sizes: {
		raw: number;
		gzip: number;
		brotli: number;
	};
};

const sleep = async (ms: number) =>
	await new Promise((resolve) => setTimeout(resolve, ms));

export type APIPromise<T, E> = Promise<
	{ ok: true; data: T } | { ok: false; error: E }
>;

export class DoctorImport {
	private errors: Error[] = [];
	private spinner: Ora = ora({
		spinner: cliSpinners.aesthetic,
	});

	protected runSpinnerStep(
		text: string,
		spinner: keyof typeof cliSpinners = "dots2",
	): void {
		this.spinner.spinner = cliSpinners[spinner];
		this.spinner.text = text;

		if (!this.spinner.isSpinning) {
			this.spinner.start();
		}
	}

	protected logStepError(title: string, error: unknown): void {
		this.spinner.stop();
		console.error(
			chalk.bgRed.white.bold(" ERROR "),
			chalk.white.underline(title),
			chalk.dim(
				`\n\t* ${error instanceof Error ? error.message : String(error)}`,
			),
		);
	}

	protected logBuildMessages(
		level: "error" | "warning",
		messages: Message[],
	): void {
		if (messages.length === 0) return;

		const isError = level === "error";
		const title = isError
			? chalk.red.bold("* esbuild errors")
			: chalk.yellow.bold("* esbuild warnings");
		const badge = isError
			? chalk.bgRed.white.bold(" ERROR ")
			: chalk.bgYellow.black.bold(" WARN ");
		const log = isError ? console.error : console.warn;

		log(title);
		for (const message of messages) {
			const id = message.id ? chalk.dim(`[${message.id}]`) : "";

			log(`${badge}${id} ${chalk.white.underline(message.text)}`);
			if (message.location) {
				log(
					chalk.dim("\tat ") +
						chalk.cyan(
							`${message.location.file}:${message.location.line}:${message.location.column}`,
						),
				);
				if (message.location.lineText) {
					const column = Math.max(message.location.column, 0);
					const length = Math.max(message.location.length, 1);

					log(`${chalk.dim("       | ")}${message.location.lineText}`);
					log(
						`${chalk.dim("       | ")}${" ".repeat(column)}${chalk.green("~".repeat(length))}`,
					);
				}
			}
		}
	}

	protected isBuildFailure(error: unknown): error is BuildFailure {
		return (
			error instanceof Error &&
			"errors" in error &&
			Array.isArray(error.errors) &&
			"warnings" in error &&
			Array.isArray(error.warnings)
		);
	}

	protected getPackageName(importPath: string): string {
		const parts = importPath.split("/");
		if (importPath.startsWith("@")) {
			return `${parts[0]}/${parts[1]}`;
		}

		if (!parts[0]) {
			throw new Error("package name is required");
		}

		return parts[0];
	}

	protected async createTmpDir(prefix: string): APIPromise<string, Error> {
		try {
			const data = await fs.mkdtemp(path.join(os.tmpdir(), prefix));

			return { ok: true, data };
		} catch (error) {
			return {
				ok: false,
				error: new Error(
					`${error instanceof Error ? error.message : "unknown error"}`,
				),
			};
		}
	}

	async measure(importPath: string): APIPromise<DoctorImportReturns, Error> {
		this.runSpinnerStep(
			`Preparing everything for ${chalk.cyan(importPath)}...`,
			"aesthetic",
		);

		await sleep(1500);
		const tmpdir = await this.createTmpDir("doctor-import-");
		if (!tmpdir.ok) {
			this.logStepError(
				"It wasn't possible to create a folder to install the package:",
				tmpdir.error,
			);
			return { ok: false, error: tmpdir.error };
		}

		try {
			this.runSpinnerStep(
				`Writing ${chalk.cyan("package.json")} inside the temporary folder...`,
				"dots2",
			);

			await sleep(400);
			await fs.writeFile(
				path.join(tmpdir.data, "package.json"),
				JSON.stringify({ type: "module" }),
				{
					encoding: "utf-8",
					flush: true,
				},
			);
		} catch (error) {
			this.logStepError(
				`Error writing to the file ${path.join(tmpdir.data, "package.json")}`,
				error,
			);
			return {
				ok: false,
				error: new Error(
					`fatal error setting up the package.json ${error instanceof Error ? error.message : "unknown error"}`,
				),
			};
		}

		this.runSpinnerStep(
			`Searching for package ${chalk.cyan(importPath)}...`,
			"dots2",
		);
		await sleep(350);
		const common = await execa("npm", ["install", importPath], {
			cwd: tmpdir.data,
			reject: false,
		});

		if (common.failed) {
			this.logStepError("Error installing the package:", common);
			return {
				ok: false,
				error: new Error(`error installing the package: ${common.message}`),
			};
		}

		let builder: BuildResult<{ write: false }>;
		try {
			this.runSpinnerStep(
				`Bundling ${chalk.cyan(importPath)} with ${chalk.cyan("esbuild")}...`,
				"arc",
			);
			await sleep(500);
			builder = await build({
				stdin: {
					contents: `import * as value from ${JSON.stringify(importPath)}`,
					resolveDir: tmpdir.data,
				},
				logLevel: "silent",
				write: false,
				bundle: true,
				platform: "browser",
				minify: true,
				outfile: path.join(importPath, "build.js"),
			});

			this.logBuildMessages("warning", builder.warnings);
		} catch (error) {
			if (this.isBuildFailure(error)) {
				this.spinner.stop();
				this.logBuildMessages("warning", error.warnings);
				this.logBuildMessages("error", error.errors);

				return {
					ok: false,
					error: new Error(`error building the import: ${error.message}`),
				};
			}

			this.logStepError("Error building the import:", error);
			return {
				ok: false,
				error: new Error(
					`error building the import: ${error instanceof Error ? error.message : "unknown error"}`,
				),
			};
		}

		try {
			this.runSpinnerStep("Removing temporary files...", "line");
			await sleep(250);
			await fs.rm(tmpdir.data, {
				force: true,
				recursive: true,
			});
		} catch (error) {
			this.logStepError("Error removing temporary files:", error);
			return {
				ok: false,
				error: new Error(
					`error removing temporary files: ${error instanceof Error ? error.message : "unknown error"}`,
				),
			};
		}

		const outputFile = builder.outputFiles[0];
		if (!outputFile) {
			this.logStepError(
				"It wasn't possible to read the generated bundle:",
				new Error("missing output file"),
			);
			return {
				ok: false,
				error: new Error(`error getting the builder's content`),
			};
		}

		this.runSpinnerStep("Calculating bundle and gzip sizes...", "earth");
		await sleep(250);
		const raw = outputFile.contents.byteLength;
		const compressedSize = await gzipSize(outputFile.text);
		const bs = await brotliSize(outputFile.text);
		this.spinner.succeed(
			`${chalk.green("DONE")} ${chalk.cyan(importPath)} ${chalk.dim(
				`raw: ${prettyBytes(raw)} | gzip: ${prettyBytes(compressedSize)} | brotli: ${prettyBytes(bs)}`,
			)}`,
		);

		return {
			ok: true,
			data: {
				importPath: importPath,
				sizes: {
					raw: raw,
					gzip: compressedSize,
					brotli: bs,
				},
			},
		};
	}
}

export async function diagnoseImport(
	importPath: string,
): APIPromise<DoctorImportReturns, Error> {
	const instance = new DoctorImport();

	return await instance.measure(importPath);
}
