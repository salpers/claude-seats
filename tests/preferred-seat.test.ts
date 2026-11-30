import { strictEqual } from "node:assert/strict";
import path from "node:path";
import process from "node:process";
import { test } from "node:test";
import { seedRouting, seedSessions } from "./routing-fixture.ts";
import type { Context } from "./shim-fixture.ts";
import { assertLaunch, fixture, run } from "./shim-fixture.ts";

const success = 0;
const prefer = (seat: string): Readonly<Record<string, string>> =>
	Object.fromEntries([["CLAUDE_SEATS_PREFER", seat]]);
const sessionId = "11111111-2222-4333-8444-555555555555";

await test("a preferred seat with headroom wins over the seat automatic routing would pick", async (context: Context): Promise<void> => {
	const setup = await fixture(context);
	await seedRouting(setup, {
		dev: { fiveHour: 100, sevenDay: 1 },
		dev2: { fiveHour: 10, sevenDay: 52 },
		main: { fiveHour: 10, sevenDay: 100 },
	});
	await seedSessions(setup, "dev3", [process.pid, process.ppid]);
	const result = await run(setup, ["-r", sessionId], {
		env: prefer("dev3"),
	});
	strictEqual(result.status, success, result.stderr);
	assertLaunch(result.stdout, [
		"set",
		path.join(setup.home, ".claude-dev3"),
		"--resume",
		sessionId,
	]);
});

await test("an exhausted preferred seat falls back to automatic routing", async (context: Context): Promise<void> => {
	const setup = await fixture(context);
	await seedRouting(setup, {
		dev: { fiveHour: 100, sevenDay: 1 },
		dev2: { fiveHour: 10, sevenDay: 52 },
		main: { fiveHour: 10, sevenDay: 100 },
	});
	await seedSessions(setup, "dev3", [process.pid, process.ppid]);
	const result = await run(setup, ["-r", sessionId], {
		env: prefer("dev"),
	});
	strictEqual(result.status, success, result.stderr);
	assertLaunch(result.stdout, [
		"set",
		path.join(setup.home, ".claude-dev2"),
		"--resume",
		sessionId,
	]);
});
