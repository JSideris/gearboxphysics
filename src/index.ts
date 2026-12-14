import { APEX_HOST, ENGINES, WWW_HOST, type EngineRoute } from "./engines";

export type Env = {
	ASSETS: {
		fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
	};
};

const HOP_BY_HOP = new Set([
	"connection",
	"keep-alive",
	"proxy-authenticate",
	"proxy-authorization",
	"te",
	"trailers",
	"transfer-encoding",
	"upgrade",
]);

function findEngine(pathname: string): EngineRoute | undefined {
	return ENGINES.find(
		(engine) => pathname === engine.prefix || pathname.startsWith(`${engine.prefix}/`),
	);
}

function redirect(location: string, status = 301): Response {
	return new Response(null, {
		status,
		headers: { location },
	});
}

function filterHeaders(source: Headers): Headers {
	const headers = new Headers();
	for (const [key, value] of source) {
		if (!HOP_BY_HOP.has(key.toLowerCase())) {
			headers.set(key, value);
		}
	}
	return headers;
}

/**
 * If Location targets the upstream origin prefix, rewrite to the public /2d or /3d path.
 * Otherwise return the Location unchanged (absolute URL string).
 */
function rewriteLocation(
	location: string,
	engine: EngineRoute,
	upstreamUrl: URL,
	publicOrigin: string,
): string {
	let absolute: URL;
	try {
		absolute = new URL(location, upstreamUrl);
	} catch {
		return location;
	}

	const originUrl = new URL(engine.origin);
	const originPath = originUrl.pathname.replace(/\/$/, "") || "";

	const sameHost = absolute.host === originUrl.host;
	const underPrefix =
		absolute.pathname === originPath ||
		absolute.pathname.startsWith(`${originPath}/`);

	if (!sameHost || !underPrefix) {
		return absolute.href;
	}

	const rest = absolute.pathname.slice(originPath.length);
	const publicPath = `${engine.prefix}${rest || "/"}`;
	return `${publicOrigin}${publicPath}${absolute.search}${absolute.hash}`;
}

async function proxyEngine(
	request: Request,
	engine: EngineRoute,
	url: URL,
): Promise<Response> {
	const method = request.method.toUpperCase();
	if (method !== "GET" && method !== "HEAD") {
		return new Response("Method Not Allowed", {
			status: 405,
			headers: { allow: "GET, HEAD" },
		});
	}

	const rest = url.pathname.slice(engine.prefix.length);
	const upstreamPath = rest === "" ? "/" : rest;
	const upstreamUrl = new URL(`${engine.origin}${upstreamPath}${url.search}`);

	const upstream = await fetch(upstreamUrl, {
		method,
		redirect: "manual",
		headers: request.headers,
	});

	const headers = filterHeaders(upstream.headers);
	const location = upstream.headers.get("location");
	if (location) {
		headers.set(
			"location",
			rewriteLocation(location, engine, upstreamUrl, url.origin),
		);
	}

	return new Response(upstream.body, {
		status: upstream.status,
		statusText: upstream.statusText,
		headers,
	});
}

const worker = {
	async fetch(request: Request, env: Env): Promise<Response> {
		const url = new URL(request.url);

		if (url.hostname === WWW_HOST) {
			const target = new URL(url.href);
			target.hostname = APEX_HOST;
			target.protocol = "https:";
			return redirect(target.href);
		}

		const engine = findEngine(url.pathname);
		if (engine) {
			if (url.pathname === engine.prefix) {
				const target = new URL(url.href);
				target.pathname = `${engine.prefix}/`;
				return redirect(target.href);
			}
			return proxyEngine(request, engine, url);
		}

		return env.ASSETS.fetch(request);
	},
};

export default worker;
