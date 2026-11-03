import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { lstat, readFile, realpath } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { installFixture } from "./install-fixture.ts";
import type { Context, Fixture } from "./shim-fixture.ts";
import { assertLaunch, run } from "./shim-fixture.ts";

const success = 0;
const unavailable = 1;
const hubEntries = [
	"settings.json",
	"CLAUDE.md",
	"plans",
	"plugins",
	"skills",
	"workflows",
];

const seatsFile = (setup: Fixture): string =>
	path.join(setup.home, ".claude-shared/seats.json");
const assertLink = async (file: string, target: string): Promise<void> => {
	const info = await lstat(file);
	ok(info.isSymbolicLink(), file);
	strictEqual(await realpath(file), await realpath(target));
};
const assertHubLinks = async (setup: Fixture, seat: string): Promise<void> => {
	await Promise.all(
		hubEntries.map(async (name): Promise<void> => {
			await assertLink(
				path.join(seat, name),
				path.join(setup.home, ".claude", name),
			);
		}),
	);
};

const assertAdded = async (setup: Fixture, seat: string): Promise<void> => {
	const added = await run(setup, ["add", "dev4"]);
	strictEqual(added.status, success, added.stderr);
	ok(added.stderr.includes("cc: Added seat dev4."), added.stderr);
	ok(added.stderr.includes("cc: using dev4\n"), added.stderr);
	assertLaunch(added.stdout, ["set", seat]);
	const seats: unknown = JSON.parse(await readFile(seatsFile(setup), "utf8"));
	deepStrictEqual(seats, ["main", "dev", "dev2", "dev3", "dev4"]);
};

await test("cc add registers a seat, links it like the others and starts Claude there to log in", async (context: Context): Promise<void> => {
	const setup = await installFixture(context);
	const seat = path.join(setup.home, ".claude-dev4");
	await assertAdded(setup, seat);
	await assertLink(
		path.join(seat, "projects"),
		path.join(setup.home, ".claude-shared/projects"),
	);
	await assertHubLinks(setup, seat);
	await assertHubLinks(setup, path.join(setup.home, ".claude-dev"));
});

await test("cc add refuses an existing or invalid name and leaves seats.json alone", async (context: Context): Promise<void> => {
	const setup = await installFixture(context);
	const results = await Promise.all(
		["dev3", "../escape", "shared"].map(async (name) =>
			run(setup, ["add", name]),
		),
	);
	for (const result of results) {
		strictEqual(result.status, unavailable, result.stderr);
		strictEqual(result.stdout, "");
		strictEqual(result.stderr.includes("cc: using"), false, result.stderr);
	}
	const missing = await lstat(seatsFile(setup)).catch(() => "missing");
	strictEqual(missing, "missing");
});
