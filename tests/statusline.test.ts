import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { mkdir, readFile, stat, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import type { Context, Fixture } from "./shim-fixture.ts";
import { fixture, run } from "./shim-fixture.ts";

const success = 0;
const failure = 1;
const padding = 1;
const root = path.dirname(import.meta.dirname);
const fiveHour = '{"resets_at":1789744800,"used_percentage":10}';
const sevenDay = '{"resets_at":1790334000,"used_percentage":1}';
const input = `{"rate_limits":{"five_hour":${fiveHour},"seven_day":${sevenDay}}}`;
// Non-ASCII text, a quote and shell metacharacters must reach the output unchanged.
const own = "Opus | /tmp/日本語 | it's cwd | feature* | ctx 12%";
const prefix = `${own} | `;
const suffix = " · 5h 10% ↻17:20 · 7d 1% ↻Fri 13:00\n";
const env = Object.fromEntries([["TZ", "Europe/Berlin"]]);
const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);
const shellQuote = (text: string): string =>
	`'${text.replaceAll("'", String.raw`'\''`)}'`;
const seedCache = async (setup: Fixture): Promise<void> => {
	const state = path.join(setup.directory, "state");
	await mkdir(state, { recursive: true });
	await writeFile(
		path.join(state, "usage-dev3.json"),
		'{"fetchedAt":0,"usage":{"fiveHour":{"resetAt":"2026-09-18T15:20:00.000Z","utilization":10},"sevenDay":{"resetAt":"2026-09-25T11:00:00.000Z","utilization":1}}}',
	);
};
const settingsFile = (setup: Fixture): string =>
	path.join(setup.home, ".claude/settings.json");
const fakeClaude = `#!/bin/zsh -f
exec node --input-type=module -e '
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
const directory = process.env.CLAUDE_CONFIG_DIR ?? path.join(process.env.HOME, ".claude");
const settings = JSON.parse(readFileSync(path.join(directory, "settings.json"), "utf8"));
const result = spawnSync("/bin/sh", ["-c", settings.statusLine.command], { input: readFileSync(0), encoding: "utf8" });
process.stdout.write(result.stdout);
process.stderr.write(result.stderr);
process.exit(result.status ?? 1);
'
`;

const setupStatusline = async (
	context: Context,
	withPrefix = true,
): Promise<Fixture> => {
	const setup = await fixture(context);
	await mkdir(path.dirname(settingsFile(setup)), { recursive: true });
	await writeFile(setup.binary, fakeClaude);
	if (withPrefix) {
		await writeFile(
			settingsFile(setup),
			JSON.stringify({
				statusLine: {
					command: `printf '%s\\n' ${shellQuote(own)}`,
					padding,
					type: "command",
				},
			}),
		);
	}
	await mkdir(path.join(setup.home, ".claude-dev3"));
	await symlink(
		settingsFile(setup),
		path.join(setup.home, ".claude-dev3/settings.json"),
	);
	return setup;
};

await test("cc installs and executes the full statusline for dev3 and bare main through shared settings", async (context: Context): Promise<void> => {
	const setup = await setupStatusline(context);
	await Promise.all(
		["dev3", "main"].map(async (seat): Promise<void> => {
			const rendered = await run(setup, [`@${seat}`], { env, input });
			strictEqual(rendered.status, success, rendered.stderr);
			strictEqual(rendered.stdout, `${prefix}${seat}${suffix}`);
		}),
	);
	const before = await stat(settingsFile(setup));
	await run(setup, ["@main"], { env, input });
	const after = await stat(settingsFile(setup));
	strictEqual(after.mtimeMs, before.mtimeMs);
});

await test("the launched statusline uses per-seat router snapshots before the first response", async (context: Context): Promise<void> => {
	const setup = await setupStatusline(context);
	await seedCache(setup);
	const cached = await run(setup, ["@dev3"], { env, input: "{}" });
	strictEqual(cached.status, success, cached.stderr);
	strictEqual(cached.stdout, `${prefix}dev3${suffix}`);
	const missing = await run(setup, ["@main"], { env, input: "{}" });
	strictEqual(missing.status, success, missing.stderr);
	strictEqual(missing.stdout, `${prefix}main · 5h — · 7d —\n`);
});

await test("partial or malformed usage windows render a dash and keep the prefix", async (context: Context): Promise<void> => {
	const setup = await setupStatusline(context);
	await Promise.all(
		[
			['{"five_hour":{"used_percentage":10}}', "5h 10% · 7d —"],
			['{"seven_day":{"used_percentage":1}}', "5h — · 7d 1%"],
			['{"five_hour":null}', "5h — · 7d —"],
			['{"five_hour":[1,2]}', "5h — · 7d —"],
			["{}", "5h — · 7d —"],
		].map(async ([limits, expected]: readonly string[]): Promise<void> => {
			const rendered = await run(setup, ["@main"], {
				env,
				input: `{"rate_limits":${limits}}`,
			});
			strictEqual(rendered.status, success, rendered.stderr);
			strictEqual(rendered.stdout, `${prefix}main · ${expected}\n`);
		}),
	);
});

await test("a fresh setup gets a runnable statusline and malformed input is quiet", async (context: Context): Promise<void> => {
	const setup = await setupStatusline(context, false);
	const rendered = await run(setup, ["@main"], { env, input });
	strictEqual(rendered.status, success, rendered.stderr);
	strictEqual(rendered.stdout, `main${suffix}`);
	const malformed = await run(setup, ["@main"], {
		env,
		input: "private invalid input",
	});
	strictEqual(malformed.stdout, "main · 5h — · 7d —\n");
	strictEqual(malformed.stderr, "cc: using main\nreturned:0\n");
});

await test("invalid statusLine settings refuse launch without replacing the prior command", async (context: Context): Promise<void> => {
	const setup = await setupStatusline(context);
	await writeFile(
		settingsFile(setup),
		'{ "autoContinueAtUsageLimit": false, "statusLine": { "command": 42 } }',
	);
	const before = await readFile(settingsFile(setup), "utf8");
	const result = await run(setup, ["@main"], { env, input });
	strictEqual(result.status, failure);
	ok(result.stderr.includes("Cannot configure statusLine"));
	strictEqual(await readFile(settingsFile(setup), "utf8"), before);
});

await test("settings retain padding and the prefix command after installation", async (context: Context): Promise<void> => {
	const setup = await setupStatusline(context);
	await run(setup, ["@main"], { env, input });
	const parsed: unknown = JSON.parse(
		await readFile(settingsFile(setup), "utf8"),
	);
	ok(isRecord(parsed));
	const { statusLine } = parsed;
	ok(isRecord(statusLine));
	deepStrictEqual(Object.keys(statusLine).toSorted(), [
		"command",
		"padding",
		"type",
	]);
	strictEqual(statusLine["padding"], padding);
});

const seedOldStatusline = async (setup: Fixture): Promise<void> => {
	const parsed: unknown = JSON.parse(
		await readFile(settingsFile(setup), "utf8"),
	);
	ok(isRecord(parsed));
	const { statusLine } = parsed;
	ok(isRecord(statusLine));
	const existing = statusLine["command"];
	ok(typeof existing === "string");
	const oldCommand = `${shellQuote(path.join(setup.directory, "removed node/bin/node"))} ${shellQuote(path.join(root, "src/statusline-cli.mjs"))}`;
	await writeFile(
		settingsFile(setup),
		JSON.stringify({
			...parsed,
			statusLine: {
				...statusLine,
				command: `${oldCommand} --prefix-command ${shellQuote(existing)}`,
			},
		}),
	);
};

await test("a Node upgrade keeps the prefix command runnable after the old executable is removed", async (context: Context): Promise<void> => {
	const setup = await setupStatusline(context);
	await seedOldStatusline(setup);
	const rendered = await run(setup, ["@dev3"], { env, input });
	strictEqual(rendered.status, success, rendered.stderr);
	strictEqual(rendered.stdout, `${prefix}dev3${suffix}`);
	strictEqual(rendered.stderr, "cc: using dev3\nreturned:0\n");
});

await test("prefix command failures discard stderr and still render the seat segment", async (context: Context): Promise<void> => {
	const setup = await setupStatusline(context);
	await writeFile(
		settingsFile(setup),
		JSON.stringify({
			statusLine: {
				command: "printf 'private diagnostic' >&2; exit 1",
				type: "command",
			},
		}),
	);
	const result = await run(setup, ["@main"], { env, input });
	strictEqual(result.status, success, result.stderr);
	strictEqual(result.stdout, `main${suffix}`);
	strictEqual(result.stderr, "cc: using main\nreturned:0\n");
});
