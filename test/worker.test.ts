import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import type { Env } from "../src/index";

type FetchCall = {
	url: string;
	init?: RequestInit;
};

function createEnv(assetHandler?: (request: Request) => Promise<Response>): Env {
	return {
		ASSETS: {
			fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
				const request = input instanceof Request ? input : new Request(input, init);
				if (assetHandler) {
					return assetHandler(request);
				}
				return new Response("landing", {
					status: 200,
					headers: { "content-type": "text/html" },
				});
			},
		},
	};
}

function request(url: string, init?: RequestInit): Request {
	return new Request(url, init);
}

describe("gearboxphysics worker", () => {
	let fetchCalls: FetchCall[];
	let originalFetch: typeof fetch;

	beforeEach(() => {
		fetchCalls = [];
		originalFetch = globalThis.fetch;
		globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
			const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
			fetchCalls.push({ url, init });
			return new Response("upstream", {
				status: 200,
				headers: {
					"content-type": "text/html",
					connection: "keep-alive",
					"keep-alive": "timeout=5",
					"transfer-encoding": "chunked",
					"x-custom": "ok",
				},
			});
		}) as typeof fetch;
	});

	afterEach(() => {
		globalThis.fetch = originalFetch;
		vi.restoreAllMocks();
	});

	describe("www redirect", () => {
		it("301s www to apex keeping path and query", async () => {
			const res = await worker.fetch(
				request("https://www.gearboxphysics.com/docs?x=1"),
				createEnv(),
			);
			expect(res.status).toBe(301);
			expect(res.headers.get("location")).toBe("https://gearboxphysics.com/docs?x=1");
			expect(fetchCalls).toHaveLength(0);
		});

		it("301s www root to apex root", async () => {
			const res = await worker.fetch(
				request("https://www.gearboxphysics.com/"),
				createEnv(),
			);
			expect(res.status).toBe(301);
			expect(res.headers.get("location")).toBe("https://gearboxphysics.com/");
		});
	});

	describe("trailing slash redirects", () => {
		it("301s /2d to /2d/ keeping query", async () => {
			const res = await worker.fetch(
				request("https://gearboxphysics.com/2d?ref=home"),
				createEnv(),
			);
			expect(res.status).toBe(301);
			expect(res.headers.get("location")).toBe("https://gearboxphysics.com/2d/?ref=home");
			expect(fetchCalls).toHaveLength(0);
		});

		it("301s /3d to /3d/ keeping query", async () => {
			const res = await worker.fetch(
				request("https://gearboxphysics.com/3d?v=1"),
				createEnv(),
			);
			expect(res.status).toBe(301);
			expect(res.headers.get("location")).toBe("https://gearboxphysics.com/3d/?v=1");
		});
	});

	describe("engine proxy", () => {
		it("proxies /2d/rest to Gearbox2D origin with query", async () => {
			const res = await worker.fetch(
				request("https://gearboxphysics.com/2d/demo/?q=1"),
				createEnv(),
			);
			expect(res.status).toBe(200);
			expect(await res.text()).toBe("upstream");
			expect(fetchCalls).toHaveLength(1);
			expect(fetchCalls[0].url).toBe("https://jsideris.github.io/Gearbox2D/demo/?q=1");
			expect(fetchCalls[0].init?.redirect).toBe("manual");
			expect(fetchCalls[0].init?.method).toBe("GET");
		});

		it("proxies /3d/rest to Gearbox3D origin", async () => {
			await worker.fetch(request("https://gearboxphysics.com/3d/index.html"), createEnv());
			expect(fetchCalls[0].url).toBe("https://jsideris.github.io/Gearbox3D/index.html");
		});

		it("proxies /2d/ (empty rest) to origin root", async () => {
			await worker.fetch(request("https://gearboxphysics.com/2d/"), createEnv());
			expect(fetchCalls[0].url).toBe("https://jsideris.github.io/Gearbox2D/");
		});

		it("allows HEAD for proxy routes", async () => {
			globalThis.fetch = vi.fn(async () => new Response(null, { status: 200 })) as typeof fetch;
			const res = await worker.fetch(
				request("https://gearboxphysics.com/2d/", { method: "HEAD" }),
				createEnv(),
			);
			expect(res.status).toBe(200);
			expect(fetchCalls).toHaveLength(0); // replaced fetch; check via mock
			expect(globalThis.fetch).toHaveBeenCalled();
			const call = vi.mocked(globalThis.fetch).mock.calls[0];
			const init = call[1] as RequestInit;
			expect(init.method).toBe("HEAD");
			expect(init.redirect).toBe("manual");
		});

		it("returns 405 for non-GET/HEAD on proxy routes", async () => {
			const res = await worker.fetch(
				request("https://gearboxphysics.com/2d/", { method: "POST" }),
				createEnv(),
			);
			expect(res.status).toBe(405);
			expect(res.headers.get("allow")).toBe("GET, HEAD");
			expect(fetchCalls).toHaveLength(0);
		});

		it("strips hop-by-hop headers and keeps content headers", async () => {
			const res = await worker.fetch(
				request("https://gearboxphysics.com/2d/"),
				createEnv(),
			);
			expect(res.headers.get("content-type")).toBe("text/html");
			expect(res.headers.get("x-custom")).toBe("ok");
			expect(res.headers.get("connection")).toBeNull();
			expect(res.headers.get("keep-alive")).toBeNull();
			expect(res.headers.get("transfer-encoding")).toBeNull();
		});

		it("rewrites absolute Location redirects inside the origin prefix", async () => {
			globalThis.fetch = vi.fn(async () =>
				new Response(null, {
					status: 302,
					headers: {
						location: "https://jsideris.github.io/Gearbox2D/docs/",
					},
				}),
			) as typeof fetch;

			const res = await worker.fetch(
				request("https://gearboxphysics.com/2d/old"),
				createEnv(),
			);
			expect(res.status).toBe(302);
			expect(res.headers.get("location")).toBe("https://gearboxphysics.com/2d/docs/");
		});

		it("rewrites relative Location redirects inside the origin", async () => {
			globalThis.fetch = vi.fn(async () =>
				new Response(null, {
					status: 301,
					headers: { location: "/Gearbox2D/guide.html" },
				}),
			) as typeof fetch;

			const res = await worker.fetch(
				request("https://gearboxphysics.com/2d/"),
				createEnv(),
			);
			expect(res.status).toBe(301);
			expect(res.headers.get("location")).toBe("https://gearboxphysics.com/2d/guide.html");
		});

		it("rewrites relative Location without leading slash against current path", async () => {
			globalThis.fetch = vi.fn(async () =>
				new Response(null, {
					status: 302,
					headers: { location: "next.html?ok=1" },
				}),
			) as typeof fetch;

			const res = await worker.fetch(
				request("https://gearboxphysics.com/2d/docs/old.html"),
				createEnv(),
			);
			expect(res.status).toBe(302);
			expect(res.headers.get("location")).toBe(
				"https://gearboxphysics.com/2d/docs/next.html?ok=1",
			);
		});

		it("passes through redirects outside the origin prefix", async () => {
			globalThis.fetch = vi.fn(async () =>
				new Response(null, {
					status: 302,
					headers: { location: "https://example.com/elsewhere" },
				}),
			) as typeof fetch;

			const res = await worker.fetch(
				request("https://gearboxphysics.com/3d/"),
				createEnv(),
			);
			expect(res.status).toBe(302);
			expect(res.headers.get("location")).toBe("https://example.com/elsewhere");
		});

		it("rewrites 3d origin redirects to /3d/", async () => {
			globalThis.fetch = vi.fn(async () =>
				new Response(null, {
					status: 301,
					headers: {
						location: "https://jsideris.github.io/Gearbox3D/api/",
					},
				}),
			) as typeof fetch;

			const res = await worker.fetch(
				request("https://gearboxphysics.com/3d/legacy"),
				createEnv(),
			);
			expect(res.headers.get("location")).toBe("https://gearboxphysics.com/3d/api/");
		});
	});

	describe("static assets", () => {
		it("serves non-proxy paths from ASSETS", async () => {
			const assets = vi.fn(async () => new Response("<html>home</html>", { status: 200 }));
			const res = await worker.fetch(
				request("https://gearboxphysics.com/"),
				createEnv(assets),
			);
			expect(res.status).toBe(200);
			expect(await res.text()).toBe("<html>home</html>");
			expect(assets).toHaveBeenCalledOnce();
			expect(fetchCalls).toHaveLength(0);
		});

		it("returns asset 404 for unknown paths", async () => {
			const assets = vi.fn(async () => new Response("not found", { status: 404 }));
			const res = await worker.fetch(
				request("https://gearboxphysics.com/missing"),
				createEnv(assets),
			);
			expect(res.status).toBe(404);
			expect(await res.text()).toBe("not found");
		});

		it("does not treat /2d-extra as a proxy route", async () => {
			const assets = vi.fn(async () => new Response("asset", { status: 200 }));
			await worker.fetch(
				request("https://gearboxphysics.com/2d-extra"),
				createEnv(assets),
			);
			expect(assets).toHaveBeenCalledOnce();
			expect(fetchCalls).toHaveLength(0);
		});
	});
});
