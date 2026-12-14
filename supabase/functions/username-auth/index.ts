import { createClient } from "npm:@supabase/supabase-js@2.120.0";

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
function defaultKey(jsonName: string, legacyName: string): string {
  try {
    const keys = JSON.parse(Deno.env.get(jsonName) ?? "{}");
    if (typeof keys.default === "string") return keys.default;
  } catch {
    // Local setups may only have the legacy single-key variables.
  }
  return Deno.env.get(legacyName) ?? "";
}

const serviceRoleKey = defaultKey("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY");
const anonKey = defaultKey("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY");

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
  "Content-Type": "application/json; charset=utf-8",
};

function respond(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function internalEmail(username: string): string {
  return `cp-${username}@members.capitolpulse.invalid`;
}

Deno.serve(async (request: Request): Promise<Response> => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return respond(405, { error: "Use POST for this request." });
  if (!supabaseUrl || !serviceRoleKey || !anonKey) {
    console.error("Username auth is missing server-side Supabase environment settings.");
    return respond(500, { error: "The sign-in service is not configured yet." });
  }

  let payload: { action?: string; username?: string; password?: string };
  try {
    const rawBody = await request.text();
    if (rawBody.length > 8_000) return respond(413, { error: "The request is too large." });
    payload = JSON.parse(rawBody);
    if (!payload || typeof payload !== 'object') throw new Error('Invalid request');
  } catch {
    return respond(400, { error: "Send a valid JSON request." });
  }

  const action = payload.action;
  const username = typeof payload.username === "string" ? payload.username.trim().toLowerCase() : "";
  const password = typeof payload.password === "string" ? payload.password : "";
  if (action !== "login" && action !== "signup") return respond(400, { error: "Choose sign in or create account." });
  if (!/^[a-z0-9._-]{3,24}$/.test(username)) return respond(400, { error: "Choose a valid 3–24 character username." });
  if (password.length < 8 || new TextEncoder().encode(password).length > 72) return respond(400, { error: "Your password must be at least 8 characters and at most 72 bytes." });

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const publicAuth = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  if (action === "signup") {
    const { error: createError } = await admin.auth.admin.createUser({
      email: internalEmail(username),
      password,
      email_confirm: true,
      user_metadata: { username },
    });
    if (createError) {
      console.warn("Account creation was rejected.", createError.message);
      return respond(409, { error: "That account could not be created. Try another username or sign in." });
    }
  }

  const { data, error } = await publicAuth.auth.signInWithPassword({
    email: internalEmail(username),
    password,
  });
  if (error?.status === 429) return respond(429, { error: "Too many attempts. Please wait before trying again." });
  if (error || !data.session) {
    return respond(401, {
      error: action === "signup" ? "Your account was created, but sign-in did not finish. Please sign in again." : "Username or password is incorrect.",
    });
  }

  return respond(200, {
    session: {
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
    },
    user: { username },
  });
});
