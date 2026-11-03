import type { SeatName } from "./seats.ts";

const noSelector = 0;
const selectorLength = 1;
const addLength = 2;

type ParsedArgs =
	| {
			readonly consumed: typeof addLength;
			readonly kind: "add";
			readonly ok: true;
			readonly seat: SeatName;
	  }
	| { readonly kind: "list"; readonly ok: true }
	| { readonly kind: "doctor"; readonly ok: true }
	| { readonly kind: "install"; readonly ok: true }
	| { readonly kind: "menu"; readonly ok: true }
	| { readonly kind: "panel"; readonly ok: true }
	| { readonly kind: "migrate"; readonly ok: true }
	| { readonly kind: "migrate-apply"; readonly ok: true }
	| {
			readonly kind: "auto";
			readonly ok: true;
			readonly consumed: typeof noSelector;
	  }
	| {
			readonly consumed: typeof selectorLength;
			readonly kind: "launch";
			readonly ok: true;
			readonly seat: SeatName;
	  }
	| { readonly ok: false; readonly reason: string };

const usage = (names: readonly SeatName[]): ParsedArgs => ({
	ok: false,
	reason: `Use @ to list seats, or ${names.map((name) => `@${name}`).join(", ")} to launch.`,
});

const parseSelector = (
	selector: string,
	names: readonly SeatName[],
): ParsedArgs => {
	const seat = selector.slice(selectorLength);
	if (names.includes(seat)) {
		return { consumed: selectorLength, kind: "launch", ok: true, seat };
	}
	return usage(names);
};

const parseMigrate = (args: readonly string[]): ParsedArgs => {
	const flags = args.slice(selectorLength).join(" ");
	if (flags === "") {
		return { kind: "migrate", ok: true };
	}
	if (flags === "--apply") {
		return { kind: "migrate-apply", ok: true };
	}
	return { ok: false, reason: "Use cc migrate or cc migrate --apply." };
};

const parseAdd = (args: readonly string[]): ParsedArgs => {
	const [, seat] = args;
	if (args.length === addLength && typeof seat === "string") {
		return { consumed: addLength, kind: "add", ok: true, seat };
	}
	return { ok: false, reason: "Use cc add <seat>." };
};

const parseCommand = (
	kind: "add" | "doctor" | "install" | "menu" | "migrate" | "panel",
	args: readonly string[],
): ParsedArgs => {
	if (kind === "add") {
		return parseAdd(args);
	}
	if (kind === "migrate") {
		return parseMigrate(args);
	}
	if (args.length === selectorLength) {
		return { kind, ok: true };
	}
	return { ok: false, reason: `Use cc ${kind} without additional arguments.` };
};

const parseArgs = (
	args: readonly string[],
	names: readonly SeatName[],
): ParsedArgs => {
	const [first] = args;
	if (
		first === "add" ||
		first === "doctor" ||
		first === "install" ||
		first === "menu" ||
		first === "migrate" ||
		first === "panel"
	) {
		return parseCommand(first, args);
	}
	if (first === "@") {
		if (args.length === selectorLength) {
			return { kind: "list", ok: true };
		}
		return usage(names);
	}
	if (typeof first === "string" && first.startsWith("@")) {
		return parseSelector(first, names);
	}
	return { consumed: noSelector, kind: "auto", ok: true };
};

export type { ParsedArgs };
export { parseArgs };
