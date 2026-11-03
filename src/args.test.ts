import { deepStrictEqual } from "node:assert/strict";
import { test } from "node:test";
import { parseArgs } from "./args.ts";

const names = ["main", "dev", "dev2", "dev3"];

await test("doctor, install, menu and panel are standalone router commands; escaped or seat-specific words pass through", (): void => {
	for (const kind of ["doctor", "install", "menu", "panel"]) {
		deepStrictEqual(parseArgs([kind], names), { kind, ok: true });
		deepStrictEqual(parseArgs([kind, "private argument"], names), {
			ok: false,
			reason: `Use cc ${kind} without additional arguments.`,
		});
		deepStrictEqual(parseArgs(["--", kind], names), {
			consumed: 0,
			kind: "auto",
			ok: true,
		});
		deepStrictEqual(parseArgs(["@dev", kind], names), {
			consumed: 1,
			kind: "launch",
			ok: true,
			seat: "dev",
		});
	}
});

await test("add takes exactly one seat name", (): void => {
	deepStrictEqual(parseArgs(["add", "dev4"], names), {
		consumed: 2,
		kind: "add",
		ok: true,
		seat: "dev4",
	});
	for (const args of [["add"], ["add", "dev4", "dev5"]]) {
		deepStrictEqual(parseArgs(args, names), {
			ok: false,
			reason: "Use cc add <seat>.",
		});
	}
});

await test("a leading selector chooses a seat and consumes only that argument", (): void => {
	for (const seat of ["main", "dev", "dev2", "dev3"]) {
		deepStrictEqual(parseArgs([`@${seat}`, "--resume", "abc"], names), {
			consumed: 1,
			kind: "launch",
			ok: true,
			seat,
		});
	}
});

await test("bare @ lists seats, and unknown selectors fail without reflecting input", (): void => {
	deepStrictEqual(parseArgs(["@"], names), { kind: "list", ok: true });
	for (const args of [["@unknown"], ["@api"], ["@", "extra"]]) {
		deepStrictEqual(parseArgs(args, names), {
			ok: false,
			reason: "Use @ to list seats, or @main, @dev, @dev2, @dev3 to launch.",
		});
	}
});

await test("passthrough and -- handling never interpret later Claude arguments", (): void => {
	for (const args of [
		[],
		["--resume", "abc"],
		["--", "@dev2"],
		["prompt", "@unknown"],
	]) {
		const original = [...args];
		deepStrictEqual(parseArgs(args, names), {
			consumed: 0,
			kind: "auto",
			ok: true,
		});
		deepStrictEqual(args, original);
	}
	deepStrictEqual(parseArgs(["@dev2", "--", "@unknown", ""], names), {
		consumed: 1,
		kind: "launch",
		ok: true,
		seat: "dev2",
	});
});
