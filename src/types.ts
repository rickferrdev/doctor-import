import type { Message } from "esbuild";

export type APIPromise<T, E> = Promise<
	{ ok: true; data: T } | { ok: false; error: E }
>;

export type ImportSizes = {
	raw: number;
	gzip: number;
	brotli: number;
};

export type DoctorImportResult = {
	importPath: string;
	sizes: ImportSizes;
};

export type OutputStep =
	| "setup"
	| "write-package"
	| "install"
	| "bundle"
	| "cleanup"
	| "measure";

export type DoctorImportOutput = {
	step?(step: OutputStep, message: string): void;
	error?(title: string, error: unknown): void;
	buildMessages?(level: "error" | "warning", messages: Message[]): void;
	success?(result: DoctorImportResult): void;
};

export type DoctorImportOptions = {
	output?: DoctorImportOutput;
};
