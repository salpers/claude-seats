import process from "node:process";
import type { ParsedArgs } from "./args.ts";
import { parseArgs } from "./args.ts";
import { authEnvironmentProblems } from "./claude-environment.ts";
import { launch } from "./launch.ts";
import { listSeats } from "./list-seats.ts";
import { printError, printNotices } from "./output.ts";
import type { ResumeMetadata } from "./resume.ts";
import { parseResume } from "./resume.ts";
import type { SeatEnvironment, Selection } from "./route-seats.ts";
import { routeSeats } from "./route-seats.ts";
import type { Seat, SeatName, SeatsResult } from "./seats.ts";
import { loadSeats } from "./seats.ts";
import { addSeatReport, setupCommand } from "./setup-command.ts";

const usageError = 2;
const unavailable = 1;
const argumentOffset = 2;
const zero = 0;
type Environment = Readonly<Record<string, string | undefined>>;

const fail = (message: string, exitCode = usageError): void => {
	printError(message);
	process.exitCode = exitCode;
};

type LaunchArgs = Extract<ParsedArgs, { kind: "add" | "auto" | "launch" }>;

// A resumed session stays on its seat while that seat has headroom, which keeps its prompt cache.
const routePreferred = async (
	candidates: readonly Seat[],
	options: SeatEnvironment,
): Promise<Selection> => {
	const preferred = candidates.filter(
		(seat) => seat.name === options.env["CLAUDE_SEATS_PREFER"],
	);
	if (preferred.length === zero) {
		return { exitCode: unavailable, ok: false, reason: "no preferred seat" };
	}
	const kept = await routeSeats(preferred, options);
	return kept;
};

const routedSelection = async (
	parsed: LaunchArgs,
	seats: readonly Seat[],
	options: SeatEnvironment,
): Promise<Selection> => {
	if (parsed.kind === "add" || parsed.kind === "launch") {
		const selection = await routeSeats(seats, options, parsed.seat);
		return selection;
	}
	// /seat without a name moves the session to the best seat other than its own.
	const avoided = options.env["CLAUDE_SEATS_AVOID"];
	const candidates = seats.filter((seat) => seat.name !== avoided);
	const kept = await routePreferred(candidates, options);
	if (kept.ok) {
		return kept;
	}
	const selection = await routeSeats(candidates, options);
	return selection;
};

const selectLaunch = async (
	parsed: LaunchArgs,
	seats: readonly Seat[],
	options: SeatEnvironment,
): Promise<void> => {
	const binary = options.env["CLAUDE_SEATS_CLAUDE_BIN"] ?? "claude";
	if (binary === "") {
		fail("CLAUDE_SEATS_CLAUDE_BIN must name an executable.");
		return;
	}
	const selection = await routedSelection(parsed, seats, options);
	if (!selection.ok) {
		printError(selection.reason);
		process.exitCode = selection.exitCode;
		return;
	}
	await launch(selection.seat, seats, {
		binary,
		consumed: parsed.consumed,
		notices: [...authEnvironmentProblems(options.env), ...selection.notices],
	});
};

// A new seat has no login yet, so its first Claude screen is the login.
const addAndLaunch = async (
	parsed: Extract<ParsedArgs, { kind: "add" }>,
	options: SeatEnvironment,
): Promise<void> => {
	const added = await addSeatReport(parsed.seat, options);
	if (!added.ok) {
		fail(added.messages.join("\n"), unavailable);
		return;
	}
	printNotices(added.messages);
	const registry = await loadSeats(options.home);
	if (!registry.ok) {
		fail(registry.reason, unavailable);
		return;
	}
	await selectLaunch(parsed, registry.seats, options);
};

const selectSeats = async (
	parsed: Extract<
		ParsedArgs,
		{ kind: "add" | "auto" | "launch" | "list" | "menu" | "panel" }
	>,
	seats: readonly Seat[],
	options: SeatEnvironment,
): Promise<void> => {
	if (parsed.kind === "add") {
		await addAndLaunch(parsed, options);
		return;
	}
	if (
		parsed.kind === "list" ||
		parsed.kind === "menu" ||
		parsed.kind === "panel"
	) {
		await listSeats(seats, options, parsed.kind);
		return;
	}
	await selectLaunch(parsed, seats, options);
};

const select = async (
	parsed: ParsedArgs,
	registry: SeatsResult,
	options: SeatEnvironment,
): Promise<void> => {
	// Setup commands report an invalid seat config themselves.
	if (
		parsed.ok &&
		(parsed.kind === "doctor" ||
			parsed.kind === "install" ||
			parsed.kind === "migrate" ||
			parsed.kind === "migrate-apply")
	) {
		await setupCommand(parsed, options);
		return;
	}
	if (!registry.ok) {
		fail(registry.reason, unavailable);
		return;
	}
	if (!parsed.ok) {
		fail(parsed.reason);
		return;
	}
	await selectSeats(parsed, registry.seats, options);
};

const registryNames = (registry: SeatsResult): readonly SeatName[] => {
	if (registry.ok) {
		return registry.seats.map((seat) => seat.name);
	}
	return [];
};

const resumeFor = (
	parsed: ParsedArgs,
	args: readonly string[],
): ResumeMetadata => {
	if (parsed.ok && (parsed.kind === "auto" || parsed.kind === "launch")) {
		return parseResume(args.slice(parsed.consumed));
	}
	return {};
};

const run = async (env: Environment): Promise<void> => {
	const home = env["CLAUDE_SEATS_HOME"] ?? env["HOME"] ?? "";
	if (home === "") {
		fail("Set HOME or CLAUDE_SEATS_HOME to the seat home directory.");
		return;
	}
	const args = process.argv.slice(argumentOffset);
	const registry = await loadSeats(home);
	const parsed = parseArgs(args, registryNames(registry));
	await select(parsed, registry, {
		env,
		home,
		resume: resumeFor(parsed, args),
	});
};

const environment: Environment = process.env;
if (environment["CLAUDE_SEATS_KEYCHAIN_DIR"] === "") {
	fail("CLAUDE_SEATS_KEYCHAIN_DIR must name a fixture directory or be unset.");
} else {
	await run(environment);
}
