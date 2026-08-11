import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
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

	isBuildFailure(error: unknown): error is BuildFailure {
		return (
			error instanceof Error &&
			"errors" in error &&
			Array.isArray(error.errors) &&
			"warnings" in error &&
			Array.isArray(error.warnings)
		);
	}
}
