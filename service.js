// The online service as the site sees it: signing in, the console's second factor,
// and the functions of server/schema.sql. What a player may not do is
// refused over there; hiding this page protects nothing.

import { SERVICE } from "./config.js";

const STORE = "boss-rusher-console";
// Kept for this tab only: closing it signs out of this computer.
let session = JSON.parse(sessionStorage.getItem(STORE) ?? "null");

// Not even for this tab: the page that deletes an account.
let remembers = true;
export function keepNothing() {
	remembers = false;
	session = null;
}

export class Refused extends Error {}

function keep(answer) {
	session = answer && { access: answer.access_token, refresh: answer.refresh_token, expires: Date.now() + answer.expires_in * 1000 };
	if (!remembers) return;
	if (session) sessionStorage.setItem(STORE, JSON.stringify(session));
	else sessionStorage.removeItem(STORE);
}

async function send(path, { method = "POST", body, signed = true } = {}) {
	const headers = { apikey: SERVICE.key, "Content-Type": "application/json" };
	if (signed) headers.Authorization = "Bearer " + session?.access;
	let reply;
	try {
		reply = await fetch(SERVICE.url + path, { method, headers, body: body && JSON.stringify(body), referrerPolicy: "no-referrer" });
	} catch {
		throw new Refused("offline");
	}
	const data = await reply.json().catch(() => null);
	if (reply.ok) return data;
	if (reply.status === 429) throw new Refused("too_many");
	const code = data?.error_code ?? data?.code;
	if (code === "P0001") throw new Refused(data.message);
	if (reply.status === 401 || ["session_not_found", "session_expired", "bad_jwt", "refresh_token_not_found", "refresh_token_already_used"].includes(code)) throw new Refused("session");
	throw new Refused(code ? String(code) : "offline");
}

async function signed(path, options) {
	if (!session) throw new Refused("session");
	if (Date.now() > session.expires - 60000) {
		keep(await send("/auth/v1/token?grant_type=refresh_token", { body: { refresh_token: session.refresh }, signed: false }).catch((error) => {
			if (error.message !== "offline") keep(null);
			throw error.message === "offline" ? error : new Refused("session");
		}));
	}
	return send(path, options);
}

export const isSet = () => Boolean(SERVICE.url && SERVICE.key);
export const hasSession = () => Boolean(session);
export const call = (name, body = {}) => signed("/rest/v1/rpc/" + name, { body });

export async function signIn(email, password) {
	keep(await send("/auth/v1/token?grant_type=password", { body: { email, password }, signed: false }));
}

export async function signOut() {
	if (session) await send("/auth/v1/logout?scope=local", {}).catch(() => {});
	keep(null);
}

// The authenticator app already tied to the account, or null.
export async function factor() {
	const user = await signed("/auth/v1/user", { method: "GET" });
	const known = user.factors ?? [];
	const ready = known.find((one) => one.factor_type === "totp" && one.status === "verified");
	if (ready) return ready.id;
	// One begun and never finished would forbid beginning again.
	for (const left of known) await signed("/auth/v1/factors/" + left.id, { method: "DELETE" });
	return null;
}

export const enroll = () => signed("/auth/v1/factors", { body: { factor_type: "totp", friendly_name: "Console" } });

export async function verify(id, code) {
	const challenge = await signed(`/auth/v1/factors/${id}/challenge`, { body: {} });
	keep(await signed(`/auth/v1/factors/${id}/verify`, { body: { challenge_id: challenge.id, code } }));
}

// The text of a save: base64 of a gzip, as the phone sent it.
export async function openSave(packed) {
	const bytes = Uint8Array.from(atob(packed), (letter) => letter.charCodeAt(0));
	return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
}
