import { styleText } from "node:util";
import cliSpinners from "cli-spinners";
import type { Message } from "esbuild";
import ora, { type Ora } from "ora";
import type {
	DoctorImportOutput,
	DoctorImportResult,
	OutputStep,
} from "./types.js";
import { DoctorImportUtils } from "./utils.js";

const stepSpinners: Partial<Record<OutputStep, keyof typeof cliSpinners>> = {
	setup: "aesthetic",
	"write-package": "pipe",
	install: "monkey",
	bundle: "arc",
	cleanup: "line",
	measure: "earth",
};

export class ConsoleImportOutput implements DoctorImportOutput {
	private utils: DoctorImportUtils = new DoctorImportUtils();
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
			styleText(["bgRed", "white", "bold"], " ERROR "),
			styleText(["white", "underline"], title),
			styleText(
				"dim",
				`\n\t* ${error instanceof Error ? error.message : String(error)}`,
			),
		);
	}

	buildMessages(level: "error" | "warning", messages: Message[]): void {
		if (messages.length === 0) return;

		const isError = level === "error";
		const title = isError
			? styleText(["red", "bold"], "* esbuild errors")
			: styleText(["yellow", "bold"], "* esbuild warnings");
		const badge = isError
			? styleText(["bgRed", "white", "bold"], " ERROR ")
			: styleText(["bgYellow", "black", "bold"], " WARN ");
		const log = isError ? console.error : console.warn;

		log(title);
		for (const message of messages) {
			const id = message.id ? styleText("dim", `[${message.id}]`) : "";

			log(`${badge}${id} ${styleText(["white", "underline"], message.text)}`);
			if (message.location) {
				log(
					styleText(
						"dim",
						"\tat " +
							styleText(
								"cyan",
								`${message.location.file}:${message.location.line}:${message.location.column}`,
							),
					),
				);
				if (message.location.lineText) {
					const column = Math.max(message.location.column, 0);
					const length = Math.max(message.location.length, 1);

					log(`${styleText("dim", "       | ")}${message.location.lineText}`);
					log(
						`${styleText("dim", "       | ")}${" ".repeat(column)}${styleText("green", "~".repeat(length))}`,
					);
				}
			}
		}
	}

	success(result: DoctorImportResult): void {
		const raw = `raw: ${this.utils.prettyBytes(result.sizes.raw)}`;
		const gzip = `gzip: ${this.utils.prettyBytes(result.sizes.gzip)}`;
		const brotli = `brotli: ${this.utils.prettyBytes(result.sizes.brotli)}`;

		this.spinner.succeed(
			`${styleText("green", "DONE")} ${styleText("cyan", result.importPath)} ${styleText(
				"dim",
				`${raw} | ${gzip} | ${brotli}`,
			)}`,
		);
	}
}
