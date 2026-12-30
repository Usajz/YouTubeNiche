import { sprawdz } from "./sprawdz.js";
import { zglos } from "./zglos.js";
import { ApiError, readGuess } from "./wspolne.js";

const routes = { "/sprawdz": sprawdz, "/zglos": zglos };

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin");
  const allowed = env.ALLOWED_ORIGINS.split(",").map((entry) => entry.trim());
  if (!allowed.includes(origin)) return null;
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}

export default {
  async fetch(request, env) {
    const headers = corsHeaders(request, env);
    if (!headers) return Response.json({ error: "Niedozwolona strona." }, { status: 403 });
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });

    try {
      const handler = routes[new URL(request.url).pathname];
      if (!handler) throw new ApiError(404, "Nie ma takiego adresu.");
      if (request.method !== "POST") throw new ApiError(405, "Użyj metody POST.");

      const { success } = await env.LIMIT.limit({ key: request.headers.get("CF-Connecting-IP") ?? "brak" });
      if (!success) throw new ApiError(429, "Za dużo zapytań. Spróbuj za minutę.");

      return Response.json(await handler(await readGuess(request), env), { headers });
    } catch (error) {
      if (!(error instanceof ApiError)) console.error(error);
      const known = error instanceof ApiError;
      return Response.json({ error: known ? error.message : "Błąd serwera." }, { status: known ? error.status : 502, headers });
    }
  }
};
