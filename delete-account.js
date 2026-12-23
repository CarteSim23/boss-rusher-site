// Deleting an account without the game: sign in, see whose account it is, confirm.
// The same function of server/schema.sql as the game's own button does the work.

import * as service from "./service.js";
import { language, t } from "./texts.js";
import "./page.js";

// Nothing is kept in this browser, and a console open in the same tab is not used.
service.keepNothing();

const get = (id) => document.getElementById(id);
const words = {
	invalid_credentials: t("Wrong email or password."),
	too_many: t("Too many tries. Wait a minute."),
	session: t("Your session has ended. Sign in again."),
	offline: t("The service is not answering. Try again in a moment."),
};
const reason = (error) => words[error.message] ?? t("That did not work. Write to the address below: it will be done by hand.");

function show(step) {
	for (const id of ["door", "sure", "done"]) get(id).hidden = id !== step;
	if (step !== "door") get(step).querySelector("h2").focus();
}

function say(message) {
	get("door-message").textContent = message;
	get("door-message").hidden = !message;
}

async function busy(work) {
	const buttons = [get("enter"), get("erase"), get("keep")];
	for (const button of buttons) button.disabled = true;
	try {
		await work();
	} finally {
		for (const button of buttons) button.disabled = false;
	}
}

get("sign-in").addEventListener("submit", (event) => {
	event.preventDefault();
	say("");
	busy(async () => {
		const email = get("email").value.trim();
		try {
			await service.signIn(email, get("password").value);
			const account = await service.call("my_account");
			get("who").textContent = account.name || t("No name yet");
			const saved = account.save && new Date(account.save.saved_at * 1000).toLocaleDateString(language, { day: "numeric", month: "long", year: "numeric" });
			get("what").textContent = email + " · " + (saved ? t("progress saved on {0}", saved) : t("No online save."));
			get("password").value = "";
			show("sure");
		} catch (error) {
			if (!(error instanceof service.Refused)) throw error;
			say(reason(error));
		}
	});
});

get("keep").addEventListener("click", () => busy(async () => {
	await service.signOut();
	show("door");
}));

get("erase").addEventListener("click", () => busy(async () => {
	try {
		await service.call("delete_my_account");
		show("done");
	} catch (error) {
		if (!(error instanceof service.Refused)) throw error;
		// Without an answer, nobody knows here whether it was done.
		say(error.message === "offline" ? t("No answer came back. Sign in again: if the account no longer opens, it is deleted.") : reason(error));
		show("door");
	}
	service.keepNothing();
}));
