import { makeApi } from "./_lib/handlers.js"; import { makeCache } from "./_lib/cache.js"; import { getYahoo } from "./_lib/yahoo.js";
const api = makeApi({ getYf: getYahoo, cache: makeCache() });
export default async function handler(req, res) { const d = await api.overview(); res.setHeader("Cache-Control", "public, s-maxage=120, stale-while-revalidate=300"); res.status(200).json(d); }
