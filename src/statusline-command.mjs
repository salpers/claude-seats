import { runBoundedCommand } from "./bounded-command.mjs";

const timeout = 1000;
const maxBuffer = 65_536;
const success = 0;
const trailingNewlines = /(?:\r?\n)+$/u;

/** @param {string} command @param {string} input */
const runPrefix = async (command, input) => {
	const result = await runBoundedCommand("/bin/sh", ["-c", command], {
		input,
		maxBuffer,
		timeout,
	});
	const line = result.stdout.replace(trailingNewlines, "");
	if (result.status !== success || line === "") {
		return "";
	}
	return `${line} | `;
};

/** @param {string} command @param {string} input */
const readStatuslinePrefix = async (command, input) => {
	try {
		return await runPrefix(command, input);
	} catch {
		return "";
	}
};

export { readStatuslinePrefix };
