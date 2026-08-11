import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import { join } from "node:path";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";
import type { BuildFailure } from "esbuild";
import type { APIPromise } from "./types.js";

export class DoctorImportUtils {
	normalizeImportPath(importPath: string): string {
		const parts = importPath.split("/");
		if (importPath.startsWith("@")) {
			const scope = parts[0];
			const name = parts[1];

			if (!scope || !name) {
				throw new Error("scoped package name is required");
			}

			return `${scope}/${name}`;
		}

		const name = parts[0];
		if (!name) {
			throw new Error("package name is required");
		}

		return name;
	}

	async createTmpDir(prefix: string): APIPromise<string, Error> {
		try {
			const data = await mkdtemp(join(os.tmpdir(), prefix));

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

	isBuildFailure(error: unknown): error is BuildFailure {
		return (
			error instanceof Error &&
			"errors" in error &&
			Array.isArray(error.errors) &&
			"warnings" in error &&
			Array.isArray(error.warnings)
		);
	}

	brotliSize(input: string): number {
		const options = {
			params: {
				[constants.BROTLI_PARAM_QUALITY]: 11,
				[constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_GENERIC,
				[constants.BROTLI_PARAM_LGWIN]: 22,
			},
		};

		return brotliCompressSync(input, options).length;
	}

	gzipSize(input: string): number {
		return gzipSync(input, {
			level: 9,
			memLevel: 9,
			strategy: 4,
		}).length;
	}

	prettyBytes(input: number): string {
		if (input === 0) return "0 B";

		const units = ["B", "KB", "MB", "GB", "TB"];
		const exponent = Math.floor(Math.log(input) / Math.log(1024));
		const value = input / 1024 ** exponent;

		return `${value.toFixed(2)} ${units[exponent]}`;
	}
}
