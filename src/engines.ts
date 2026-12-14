export type EngineRoute = {
	/** Public path prefix on gearboxphysics.com, e.g. "/2d" */
	prefix: string;
	/** Upstream GitHub Pages origin base, no trailing slash */
	origin: string;
};

/**
 * Proxy route table. Add a row to mount another engine under this domain.
 */
export const ENGINES: readonly EngineRoute[] = [
	{
		prefix: "/2d",
		origin: "https://jsideris.github.io/Gearbox2D",
	},
	{
		prefix: "/3d",
		origin: "https://jsideris.github.io/Gearbox3D",
	},
] as const;

export const APEX_HOST = "gearboxphysics.com";
export const WWW_HOST = "www.gearboxphysics.com";
