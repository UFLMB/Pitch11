import { withSupabase } from "npm:@supabase/server";

const ALLOWED_ORIGINS = new Set([
  "https://uflmb.github.io",
  "http://localhost:4173",
  "http://127.0.0.1:4173",
]);
const cors = (origin: string) => ({
  "Access-Control-Allow-Origin": ALLOWED_ORIGINS.has(origin) ? origin : "https://uflmb.github.io",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
  "Vary": "Origin",
});
const json = (body: unknown, status = 200, origin = "") =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors(origin), "Content-Type": "application/json" },
  });
function finiteVector(value: unknown, min: number, max: number) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid vector.");
  const source = value as Record<string, unknown>;
  const result: Record<string, number> = {};
  for (const axis of ["x", "y", "z"]) {
    if (!(axis in source)) continue;
    const number = Number(source[axis]);
    if (!Number.isFinite(number)) throw new Error("Vector values must be finite.");
    result[axis] = Math.max(min, Math.min(max, number));
  }
  if (!Object.keys(result).length) throw new Error("Empty vector.");
  return result;
}
function validatePatches(value: unknown) {
  if (!Array.isArray(value) || value.length > 500) throw new Error("Patches must be an array of at most 500 entries.");
  const seen = new Set<string>();
  return value.map((entry) => {
    if (!entry || typeof entry !== "object") throw new Error("Invalid patch entry.");
    const item = entry as Record<string, unknown>;
    if (typeof item.id !== "string" || !item.id.trim() || item.id.length > 4000 || seen.has(item.id)) throw new Error("Invalid or duplicate object ID.");
    seen.add(item.id);
    if (!item.patch || typeof item.patch !== "object" || Array.isArray(item.patch)) throw new Error("Invalid object patch.");
    const source = item.patch as Record<string, unknown>;
    const allowed = new Set(["position", "rotation", "scale", "visible", "color", "roughness", "metalness"]);
    for (const key of Object.keys(source)) if (!allowed.has(key)) throw new Error("Unsupported patch property: " + key);
    const patch: Record<string, unknown> = {};
    if ("position" in source) patch.position = finiteVector(source.position, -500, 500);
    if ("rotation" in source) patch.rotation = finiteVector(source.rotation, -Math.PI * 8, Math.PI * 8);
    if ("scale" in source) patch.scale = finiteVector(source.scale, 0.05, 10);
    if ("visible" in source) {
      if (typeof source.visible !== "boolean") throw new Error("Visibility must be boolean.");
      patch.visible = source.visible;
    }
    if ("color" in source) {
      if (typeof source.color !== "string" || !/^#[0-9a-f]{6}$/i.test(source.color)) throw new Error("Color must be a six-digit hex value.");
      patch.color = source.color.toLowerCase();
    }
    for (const key of ["roughness", "metalness"]) {
      if (key in source) {
        const number = Number(source[key]);
        if (!Number.isFinite(number)) throw new Error(key + " must be finite.");
        patch[key] = Math.max(0, Math.min(1, number));
      }
    }
    if (!Object.keys(patch).length) throw new Error("Empty object patch.");
    return { id: item.id, patch };
  });
}
const handler = withSupabase({ auth: "user" }, async (req, ctx) => {
  const origin = req.headers.get("origin") ?? "";
  try {
    if (req.method !== "POST") return json({ error: "Method not allowed." }, 405, origin);
    if (origin && !ALLOWED_ORIGINS.has(origin)) return json({ error: "Origin not allowed." }, 403, origin);
    const userId = String(ctx.jwtClaims?.sub ?? ctx.userClaims?.id ?? "");
    if (!userId) return json({ error: "Authenticated user ID is missing." }, 401, origin);
    const { data: admin, error: adminError } = await ctx.supabaseAdmin
      .from("admin_users").select("user_id").eq("user_id", userId).maybeSingle();
    if (adminError) return json({ error: "Admin authorization could not be verified." }, 500, origin);
    if (!admin) return json({ error: "Only registered PITCH 11 administrators can publish stadium changes." }, 403, origin);
    let body: Record<string, unknown>;
    try { body = await req.json(); } catch { return json({ error: "Invalid JSON body." }, 400, origin); }
    const { data: current, error: currentError } = await ctx.supabaseAdmin
      .from("stadium_overrides").select("id,version,patches,updated_at").eq("id", "main").single();
    if (currentError || !current) return json({ error: "Published stadium record is unavailable." }, 500, origin);
    if (body.action === "status") return json({ isAdmin: true, userId, version: current.version, patches: current.patches }, 200, origin);
    const expectedVersion = Number(body.expectedVersion);
    if (!Number.isInteger(expectedVersion) || expectedVersion !== Number(current.version)) {
      return json({ error: "The published stadium changed since this draft was loaded. Reload the latest version before publishing.", currentVersion: current.version }, 409, origin);
    }
    let nextPatches: ReturnType<typeof validatePatches>;
    if (body.action === "publish") {
      try { nextPatches = validatePatches(body.patches); }
      catch (error) { return json({ error: error instanceof Error ? error.message : "Invalid patches." }, 400, origin); }
    } else if (body.action === "rollback") {
      const targetVersion = Number(body.targetVersion);
      if (!Number.isInteger(targetVersion) || targetVersion < 0 || targetVersion >= Number(current.version)) {
        return json({ error: "Choose an earlier published version to restore." }, 400, origin);
      }
      const { data: previous, error: historyError } = await ctx.supabaseAdmin
        .from("stadium_override_history").select("patches").eq("version", targetVersion)
        .order("id", { ascending: false }).limit(1).maybeSingle();
      if (historyError || !previous) return json({ error: "The requested backup version was not found." }, 404, origin);
      try { nextPatches = validatePatches(previous.patches); }
      catch { return json({ error: "The saved backup is not valid and cannot be restored." }, 409, origin); }
    } else {
      return json({ error: "Unsupported action." }, 400, origin);
    }
    const { error: backupError } = await ctx.supabaseAdmin.from("stadium_override_history").insert({
      version: Number(current.version), patches: current.patches, published_by: userId,
    });
    if (backupError) return json({ error: "Could not create the automatic pre-publish backup." }, 500, origin);
    const nextVersion = Number(current.version) + 1;
    const { data: updated, error: updateError } = await ctx.supabaseAdmin.from("stadium_overrides")
      .update({ version: nextVersion, patches: nextPatches, updated_by: userId, updated_at: new Date().toISOString() })
      .eq("id", "main").eq("version", expectedVersion)
      .select("id,version,patches,updated_at").maybeSingle();
    if (updateError) return json({ error: "The stadium publish failed. The previous published version remains available in backup history." }, 500, origin);
    if (!updated) return json({ error: "Another administrator published a newer version. Reload the latest stadium before retrying." }, 409, origin);
    return json({ ok: true, action: body.action, version: updated.version, patches: updated.patches, updated_at: updated.updated_at }, 200, origin);
  } catch {
    return json({ error: "Unexpected stadium publishing error." }, 500, req.headers.get("origin") ?? "");
  }
});
Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin") ?? "";
  if (req.method === "OPTIONS") {
    if (origin && !ALLOWED_ORIGINS.has(origin)) return new Response("Origin not allowed.", { status: 403 });
    return new Response("ok", { headers: cors(origin) });
  }
  const response = await handler(req);
  const headers = new Headers(response.headers);
  Object.entries(cors(origin)).forEach(([key, value]) => headers.set(key, value));
  return new Response(response.body, { status: response.status, headers });
});