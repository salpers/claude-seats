import path from "node:path";

type Wrapper =
	| {
			readonly ok: true;
			readonly prefix: string | false;
			readonly node: string;
			readonly entrypoint: string;
	  }
	| { readonly ok: false };
const start = 0;
const shellQuote = (text: string): string =>
	`'${text.replaceAll("'", String.raw`'\''`)}'`;
const wrapperPattern =
	/^'(?<node>(?:[^']|'\\'')*)' '(?<entrypoint>(?:[^']|'\\'')*)'(?: --prefix-command '(?<prefix>(?:[^']|'\\'')*)')?$/u;
const unquote = (text: string): string =>
	text.replaceAll(String.raw`'\''`, "'");

const isWrapperPaths = (node: unknown, entrypoint: unknown): boolean => {
	if (typeof node !== "string" || typeof entrypoint !== "string") {
		return false;
	}
	const nodePath = unquote(node);
	const entrypointPath = unquote(entrypoint);
	return (
		path.isAbsolute(nodePath) &&
		path.basename(nodePath) === "node" &&
		path.isAbsolute(entrypointPath) &&
		path.basename(entrypointPath) === "statusline-cli.mjs" &&
		path.basename(path.dirname(entrypointPath)) === "src"
	);
};

const wrapperFromGroups = (
	groups: Readonly<Record<string, string>>,
): Wrapper => {
	const { node, entrypoint, prefix } = groups;
	if (
		typeof node !== "string" ||
		typeof entrypoint !== "string" ||
		!isWrapperPaths(node, entrypoint)
	) {
		return { ok: false };
	}
	if (typeof prefix === "string") {
		return {
			entrypoint: unquote(entrypoint),
			node: unquote(node),
			ok: true,
			prefix: unquote(prefix),
		};
	}
	return {
		entrypoint: unquote(entrypoint),
		node: unquote(node),
		ok: true,
		prefix: false,
	};
};

const parseWrapper = (command: string): Wrapper => {
	const match = wrapperPattern.exec(command);
	if (match === null) {
		return { ok: false };
	}
	const { groups } = match;
	if (!groups || match[start] !== command) {
		return { ok: false };
	}
	return wrapperFromGroups(groups);
};

const originalCommand = (command: string): string | false => {
	let current = command;
	let wrapper = parseWrapper(current);
	// Old Node/checkouts may no longer exist; recover the prefix command without executing them.
	while (wrapper.ok) {
		if (wrapper.prefix === false) {
			return false;
		}
		current = wrapper.prefix;
		wrapper = parseWrapper(current);
	}
	return current;
};

const rewrapStatuslineCommand = (existing: string, command: string): string => {
	const original = originalCommand(existing);
	if (original === false) {
		return command;
	}
	return `${command} --prefix-command ${shellQuote(original)}`;
};

export { parseWrapper, rewrapStatuslineCommand, shellQuote };
