import chalk from "chalk";
import cliSpinners from "cli-spinners";
import type { Message } from "esbuild";
import ora, { type Ora } from "ora";
import prettyBytes from "pretty-bytes";
import type {
	DoctorImportOutput,
	DoctorImportResult,
	OutputStep,
} from "./types.js";

const stepSpinners: Partial<Record<OutputStep, keyof typeof cliSpinners>> = {
	setup: "aesthetic",
	"write-package": "dots2",
	install: "dots2",
	bundle: "arc",
	cleanup: "line",
	measure: "earth",
};

export class ConsoleImportOutput implements DoctorImportOutput {
	private spinner: Ora = ora({
		spinner: cliSpinners.dots8Bit,
	});

	step(step: OutputStep, message: string): void {
		this.spinner.spinner = cliSpinners[stepSpinners[step] ?? "dots8Bit"];
		this.spinner.text = message;

		if (!this.spinner.isSpinning) {
			this.spinner.start();
		}
	}

	error(title: string, error: unknown): void {
		this.spinner.stop();
		console.error(
			chalk.bgRed.white.bold(" ERROR "),
			chalk.white.underline(title),
			chalk.dim(
				`\n\t* ${error instanceof Error ? error.message : String(error)}`,
			),
		);
	}

	buildMessages(level: "error" | "warning", messages: Message[]): void {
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

	success(result: DoctorImportResult): void {
		this.spinner.succeed(
			`${chalk.green("DONE")} ${chalk.cyan(result.importPath)} ${chalk.dim(
				`raw: ${prettyBytes(result.sizes.raw)} | gzip: ${prettyBytes(
					result.sizes.gzip,
				)} | brotli: ${prettyBytes(result.sizes.brotli)}`,
			)}`,
		);
	}
}
