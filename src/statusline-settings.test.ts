import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { test } from "node:test";
import { isRecord, parseJson } from "./json.ts";
import { statuslineSettings } from "./statusline-settings.ts";

const command = "'/node path/bin/node' '/repo path/src/statusline-cli.mjs'";
const padding = 2;
const shellQuote = (text: string): string =>
	`'${text.replaceAll("'", String.raw`'\''`)}'`;

const readStatusline = (text: string): Record<string, unknown> => {
	const parsed = parseJson(text);
	ok(parsed.ok && isRecord(parsed.value));
	const { statusLine } = parsed.value;
	ok(isRecord(statusLine));
	return statusLine;
};

const settingsWithCommand = (existing: string): string =>
	JSON.stringify({
		statusLine: { command: existing, padding, type: "command" },
	});

await test("rewiring after a Node upgrade or checkout move preserves the original prefix command", (): void => {
	const existing = "sh '/prefix path/old.sh'";
	const before = statuslineSettings(
		settingsWithCommand(existing),
		"'/old node/bin/node' '/old checkout/src/statusline-cli.mjs'",
	);
	ok(before.ok);
	const upgraded = statuslineSettings(before.text, command);
	const fresh = statuslineSettings(settingsWithCommand(existing), command);
	deepStrictEqual(upgraded, fresh);
	ok(upgraded.ok);
	deepStrictEqual(statuslineSettings(upgraded.text, command), upgraded);
});

await test("rewiring a standalone adapter replaces obsolete paths without retaining a prefix process", (): void => {
	const before = settingsWithCommand(
		"'/removed node/bin/node' '/old checkout/src/statusline-cli.mjs'",
	);
	const edited = statuslineSettings(before, command);
	ok(edited.ok);
	strictEqual(readStatusline(edited.text)["command"], command);
});

await test("rewiring repairs nested adapters already installed with the current Node path", (): void => {
	const existing = "sh old.sh";
	const nested = `${command} --prefix-command ${shellQuote(`'/old/bin/node' '/old/src/statusline-cli.mjs' --prefix-command ${shellQuote(existing)}`)}`;
	deepStrictEqual(
		statuslineSettings(settingsWithCommand(nested), command),
		statuslineSettings(settingsWithCommand(existing), command),
	);
});

await test("old generated paths and prefix commands retain shell quoting byte for byte", (): void => {
	const oldCommand = `${shellQuote("/old ' $(false)\n/bin/node")} ${shellQuote("/old ' checkout/src/statusline-cli.mjs")}`;
	for (const existing of [
		"",
		"sh 'prefix.sh'\n",
		"printf '%s' '$HOME `false`'",
	]) {
		const old = statuslineSettings(settingsWithCommand(existing), oldCommand);
		ok(old.ok);
		deepStrictEqual(
			statuslineSettings(old.text, command),
			statuslineSettings(settingsWithCommand(existing), command),
		);
	}
});

await test("similar commands with different executables, entrypoints or extra shell syntax are preserved", (): void => {
	for (const existing of [
		"'/bin/ruby' '/repo/src/statusline-cli.mjs'",
		"'node' '/repo/src/statusline-cli.mjs'",
		"'/bin/node' 'src/statusline-cli.mjs'",
		"'/bin/node' '/repo/src/another.ts'",
		"'/bin/node' '/other/statusline-cli.mjs'",
		`${command} --prefix-command 'old' extra`,
		`${command} --prefix-command 'old'; printf extra`,
		`${command}\n`,
	]) {
		const edited = statuslineSettings(settingsWithCommand(existing), command);
		ok(edited.ok);
		strictEqual(
			readStatusline(edited.text)["command"],
			`${command} --prefix-command ${shellQuote(existing)}`,
		);
	}
});

await test("wiring retains the prior command and unrelated settings, and is idempotent", (): void => {
	const before =
		'{ "statusLine": { "type":"command", "command":"sh old.sh", "padding": 2 }, "keep": 1e+02 }\n';
	const edited = statuslineSettings(before, command);
	ok(edited.ok);
	ok(edited.text.endsWith(', "keep": 1e+02 }\n'));
	const statusLine = readStatusline(edited.text);
	strictEqual(statusLine["padding"], padding);
	strictEqual(statusLine["command"], `${command} --prefix-command 'sh old.sh'`);
	deepStrictEqual(statuslineSettings(edited.text, command), edited);
});

await test("new settings get a real entrypoint; invalid settings are refused", (): void => {
	deepStrictEqual(statuslineSettings("{}", command), {
		ok: true,
		text: JSON.stringify({ statusLine: { command, type: "command" } }),
	});
	for (const text of [
		"{",
		"null",
		'{"statusLine":[]}',
		'{"statusLine":{"type":"other"}}',
		'{"statusLine":{"type":"command","command":42}}',
	]) {
		deepStrictEqual(statuslineSettings(text, command), { ok: false });
	}
});
