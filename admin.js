// The console: players, their saves, and the figures of the game. Everything a
// phone sent (names, devices, summaries) is written as text, never as HTML.

import { NAMES } from "./names.js";
import * as service from "./service.js";
import { language, t } from "./texts.js";

const main = document.getElementById("main");
const sheet = document.getElementById("player");
const names = NAMES[language];
let place = "players";
let search = "";
let sort = "seen"; // As admin_players takes it: seen, joined, visits, time, renown.
let offset = 0;
let version = ""; // The opinions of one version of the game, or of all of them.
let asked = 0; // Goes up at each search: a late answer to an older one is dropped.

function el(tag, options = {}, ...children) {
	const node = document.createElement(tag);
	for (const [key, value] of Object.entries(options)) {
		if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
		else if (key === "class") node.className = value;
		else if (key in node && key !== "list") node[key] = value;
		else node.setAttribute(key, value);
	}
	node.append(...children.flat().filter((child) => child !== null && child !== undefined));
	return node;
}

const words = {
	offline: t("The service is not answering. Try again in a moment."),
	too_many: t("Too many tries. Wait a minute."),
	invalid_credentials: t("Wrong email or password."),
	mfa_verification_failed: t("Wrong code, or too late: try the next one."),
	mfa_challenge_expired: t("Wrong code, or too late: try the next one."),
	session: t("Your session has ended. Sign in again."),
	PGRST202: t("The database does not know this yet: run server/schema.sql again in its SQL editor."),
	is_admin: t("An administrator is not deleted nor given a new password from here."),
};
const reason = (error) => words[error.message] ?? words.offline;

const number = (value) => Number(value ?? 0).toLocaleString(language);
const day = (value) => new Date(value).toLocaleDateString(language, { day: "numeric", month: "short", year: "numeric" });
const moment = (value) => new Date(value).toLocaleString(language, { dateStyle: "medium", timeStyle: "short" });

// Days are whole UTC days since 1970, as the game and the service count them.
const dayName = (value) => new Date(value * 864e5).toLocaleDateString(language, { timeZone: "UTC", day: "numeric", month: "short" });

function duration(seconds) {
	const minutes = Math.round(Number(seconds ?? 0) / 60);
	if (!minutes) return seconds > 0 ? t("under 1 min") : "—";
	return minutes < 60 ? t("{0} min", minutes) : t("{0} h {1}", number(Math.floor(minutes / 60)), String(minutes % 60).padStart(2, "0"));
}

const over = (total, count) => (Number(count) ? Number(total) / Number(count) : 0);

function ago(value) {
	const minutes = Math.max(0, (Date.now() - new Date(value)) / 60000);
	if (minutes < 2) return t("just now");
	if (minutes < 60) return t("{0} min ago", Math.floor(minutes));
	if (minutes < 60 * 48) return t("{0} h ago", Math.floor(minutes / 60));
	return t("{0} days ago", Math.floor(minutes / 1440));
}

const ended = (error) => ["session", "second_factor", "not_admin"].includes(error.message);

// Back to the door, saying why.
async function leave() {
	sheet.close();
	await service.signOut();
	gate(words.session);
}

// Runs an action of a button: no double click, and its refusal is said.
async function run(button, message, action) {
	button.disabled = true;
	message.textContent = "";
	try {
		await action();
	} catch (error) {
		if (!(error instanceof service.Refused)) throw error;
		if (ended(error)) await leave();
		else message.textContent = reason(error);
	} finally {
		button.disabled = false;
	}
}

const alertLine = () => el("p", { class: "error", role: "alert" });

// Signing in ---------------------------------------------------------------------

function gate(said = "") {
	const message = alertLine();
	message.textContent = said;
	const email = el("input", { type: "email", autocomplete: "username", required: true });
	const password = el("input", { type: "password", autocomplete: "current-password", required: true });
	const button = el("button", { class: "main", type: "submit" }, t("Sign in"));
	main.replaceChildren(el("form", { class: "gate", onsubmit: (event) => {
		event.preventDefault();
		run(button, message, async () => {
			await service.signIn(email.value.trim(), password.value);
			await enter();
		});
	} }, el("h1", {}, "Boss Rusher"), el("label", {}, t("Email"), email), el("label", {}, t("Password"), password), button, message));
	email.focus();
}

async function enter() {
	const me = await service.call("admin_me");
	if (!me.admin) {
		await service.signOut();
		gate(t("This account does not open the console."));
	} else if (!me.second_factor) {
		await secondStep(await service.factor());
	} else {
		frame();
		show();
	}
}

async function secondStep(id) {
	const message = alertLine();
	const code = el("input", { inputMode: "numeric", autocomplete: "one-time-code", pattern: "[0-9]{6}", maxLength: 6, required: true });
	const button = el("button", { class: "main", type: "submit" }, t("Open the console"));
	let intro = [el("h2", {}, t("Second step")), el("p", {}, t("Type the six digits shown by your authenticator app."))];
	if (!id) {
		const fresh = await service.enroll();
		id = fresh.id;
		const picture = fresh.totp.qr_code.startsWith("data:") ? fresh.totp.qr_code : "data:image/svg+xml;utf-8," + encodeURIComponent(fresh.totp.qr_code);
		intro = [el("h2", {}, t("First time here: protect the console")),
			el("p", {}, t("Scan this code with an authenticator app (Google Authenticator, Aegis…), then type the six digits it shows.")),
			el("img", { src: picture, alt: "" }), el("p", { class: "key" }, t("Or type this key in the app: {0}", fresh.totp.secret))];
	}
	main.replaceChildren(el("form", { class: "gate", onsubmit: (event) => {
		event.preventDefault();
		run(button, message, async () => {
			await service.verify(id, code.value.trim());
			await enter();
		});
	} }, intro, el("label", {}, t("Six digits"), code), button, message));
	code.focus();
}

// Frame ----------------------------------------------------------------------------

let content;

function frame() {
	content = el("div");
	const tab = (key, label) => el("button", { type: "button", "aria-current": place === key ? "page" : "false", onclick: () => {
		place = key;
		frame();
		show();
	} }, label);
	main.replaceChildren(
		el("div", { class: "bar" }, el("h1", {}, "Boss Rusher"), tab("players", t("Players")), tab("figures", t("Figures")), tab("opinions", t("Opinions")),
			el("button", { type: "button", onclick: async () => {
				await service.signOut();
				gate();
			} }, t("Sign out"))),
		content);
}

function show() {
	return { players: showPlayers, figures: showFigures, opinions: showOpinions }[place]();
}

// Asks the service, then draws; a refusal takes the place of what was to come.
async function draw(name, body, paint) {
	const turn = ++asked;
	const target = content;
	try {
		const data = await service.call(name, body);
		if (turn === asked && target === content) paint(data);
	} catch (error) {
		if (!(error instanceof service.Refused)) throw error;
		if (ended(error)) await leave();
		else if (turn === asked) {
			target.append(el("p", { class: "error", role: "alert" }, reason(error)));
		}
	}
}

// Players ---------------------------------------------------------------------------

function showPlayers() {
	const list = el("div");
	let wait;
	const field = el("input", { type: "search", value: search, placeholder: t("Name or email"), "aria-label": t("Name or email"), oninput: () => {
		clearTimeout(wait);
		wait = setTimeout(() => {
			search = field.value;
			offset = 0;
			fill();
		}, 250);
	} });
	const fill = () => draw("admin_players", { p_search: search, p_offset: offset, p_sort: sort }, (data) => list.replaceChildren(...playerList(data, fill)));
	content.replaceChildren(el("div", { class: "search" }, field), list);
	fill();
}

function playerList(data, again) {
	if (!data.players.length) return [el("p", {}, t("Nobody found."))];
	const rows = data.players.map((one) => {
		const summary = one.summary ?? {};
		return el("tr", { class: "open", onclick: () => openPlayer(one.user_id) },
			el("td", {}, el("button", { type: "button", class: "link" }, one.name || t("No name yet")), one.blocked ? el("span", { class: "tag" }, t("Blocked")) : null, el("span", { class: "under" }, one.email)),
			el("td", { title: moment(one.created_at) }, day(one.created_at)),
			el("td", { title: moment(one.seen_at) }, ago(one.seen_at)),
			el("td", { class: "number" }, number(one.visits)),
			el("td", { class: "number" }, duration(one.play_seconds)),
			el("td", { class: "number" }, number(one.renown)),
			el("td", { class: "number" }, number(summary.beaten)),
			el("td", { class: "number" }, one.summary ? number(Math.max(1, ...Object.values(summary.worlds ?? {}).map(Number))) : "—"),
			el("td", {}, one.game_version || "—"));
	});
	const by = (key, label) => el("button", { type: "button", class: "sort", "aria-pressed": sort === key ? "true" : "false", title: t("Sort"), onclick: () => {
		sort = key;
		offset = 0;
		again();
	} }, label);
	const step = (label, to, possible) => el("button", { type: "button", disabled: !possible, onclick: () => {
		offset = to;
		again();
	} }, label);
	return [
		table([t("Player"), by("joined", t("Created")), by("seen", t("Last seen")), [by("visits", t("Visits"))], [by("time", t("Play time"))], [by("renown", t("Renown"))], [t("Bosses beaten")], [t("Best level")], t("Version")], rows),
		el("div", { class: "pages" }, el("span", {}, data.total === 1 ? t("1 player") : t("{0} players", number(data.total))),
			data.total > 50 ? [step(t("Previous"), offset - 50, offset > 0), step(t("Next"), offset + 50, offset + 50 < data.total)] : []),
	];
}

// A heading in brackets is a column of numbers.
function table(headings, rows) {
	return el("div", { class: "scroll" }, el("table", {},
		el("thead", {}, el("tr", {}, headings.map((one) => Array.isArray(one) ? el("th", { class: "number" }, one[0]) : el("th", {}, one)))),
		el("tbody", {}, rows)));
}

async function openPlayer(id, said = "") {
	let one;
	try {
		one = await service.call("admin_player", { p_player: id });
	} catch (error) {
		if (!(error instanceof service.Refused)) throw error;
		if (ended(error)) await leave();
		else content.prepend(el("p", { class: "error", role: "alert" }, reason(error)));
		return;
	}
	const message = alertLine();
	const good = el("p", { class: "good", role: "status" }, said);
	const question = el("div", { hidden: true, class: "ask" });
	// Anything that cannot be taken back lightly is asked twice.
	const ask = (text, action, danger = true) => {
		const yes = el("button", { type: "button", class: danger ? "danger" : "main", onclick: () => run(yes, message, async () => {
			await action();
			question.hidden = true;
		}) }, t("Yes"));
		question.replaceChildren(el("p", {}, text), el("div", { class: "row" }, yes, el("button", { type: "button", onclick: () => (question.hidden = true) }, t("No"))));
		question.hidden = false;
		good.textContent = message.textContent = "";
		question.scrollIntoView({ block: "nearest" });
	};
	const button = (label, action, kind = "") => el("button", { type: "button", class: kind, onclick: action }, label);
	const download = (history = null) => async (event) => run(event.target, message, async () => {
		const text = await service.openSave(await service.call("admin_save", { p_player: id, p_history: history }));
		const link = el("a", { href: URL.createObjectURL(new Blob([text], { type: "application/json" })), download: `${one.name || "player"}.json` });
		link.click();
		setTimeout(() => URL.revokeObjectURL(link.href), 10000);
	});
	const save = one.save;
	sheet.replaceChildren(el("div", { class: "sheet" },
		el("header", {}, el("div", {}, el("h2", {}, one.name || t("No name yet")), one.blocked ? el("span", { class: "tag" }, t("Blocked")) : null, el("p", { class: "small" }, one.email),
			el("p", { class: "small" }, t("Version {0}", one.game_version || t("unknown")))), button(t("Close"), () => sheet.close())),
		good, message, question,
		el("section", {}, el("h3", {}, t("Activity")),
			list([[t("Created"), moment(one.created_at)], [t("Last seen"), moment(one.seen_at)], [t("Last password typed"), one.last_sign_in_at ? moment(one.last_sign_in_at) : "—"],
				[t("Visits"), number(one.visits)], [t("Play time"), duration(one.play_seconds)], [t("Length of a visit"), duration(over(one.play_seconds, one.visits))]]),
			chart(t("Play time per day"), lastDays(one.days), (of) => of.seconds, minutes)),
		el("section", {}, el("h3", {}, t("Daily challenge")),
			list([[t("Renown"), number(one.standing.renown)], [t("Place"), one.standing.place ? number(one.standing.place) : "—"]]),
			one.daily.length ? table([t("Day"), [t("Bosses")], [t("Time")], t("Class"), [t("Place")], [t("Points")]], one.daily.map((run) => el("tr", {},
				el("td", {}, dayName(run.day)), el("td", { class: "number" }, number(run.beaten) + (run.wound ? ` + ${run.wound} %` : "")), el("td", { class: "number" }, clock(run.time_ms)), el("td", {}, names.classes[run.class_id] ?? "—"),
				el("td", { class: "number" }, run.place ? t("{0} of {1}", run.place, run.players) : t("not over")), el("td", { class: "number" }, run.points ? "+" + run.points : "—")))) : el("p", {}, t("Never played it."))),
		el("section", {}, el("h3", {}, t("Progress")), save ? [
			facts(save.summary),
			el("div", { class: "row" }, el("span", { class: "small" }, t("Saved {0} from {1}", moment(save.saved_at * 1000), save.device || "?")), button(t("Download this save"), download()))] : el("p", {}, t("No online save."))),
		el("section", {}, el("h3", {}, t("Older saves")), one.history.length ? el("ul", { class: "older" }, one.history.map((old) => el("li", {},
			el("span", {}, moment(old.saved_at * 1000), el("span", { class: "small" }, ` — ${number(old.summary.fights)} ${t("Fights").toLowerCase()}, ${number(old.summary.pieces)} ${t("Pieces").toLowerCase()}`)),
			button(t("Give back"), () => ask(t("Give back the save of {0}? The one in place now is kept with the older ones.", moment(old.saved_at * 1000)), async () => {
				await service.call("admin_restore", { p_player: id, p_history: old.id });
				await openPlayer(id, t("Done. The phone takes it the next time the game opens."));
			}, false))))) : el("p", {}, t("None kept yet."))),
		el("section", {}, el("h3", {}, t("Account")), el("div", { class: "row" },
			button(t("New password"), () => ask(t("Make a new password? The old one stops working and the player has to sign in again."), async () => {
				good.textContent = t("Give this password to the player. It is shown only once: {0}", await service.call("admin_new_password", { p_player: id }));
			})),
			one.blocked ? button(t("Unblock"), (event) => run(event.target, message, async () => {
				await service.call("admin_block", { p_player: id, p_blocked: false });
				await openPlayer(id);
				show();
			})) : button(t("Block"), () => ask(t("Block this player? They keep playing on their phone, but nothing is saved online any more."), async () => {
				await service.call("admin_block", { p_player: id, p_blocked: true });
				await openPlayer(id);
				show();
			})),
			button(t("Delete"), () => ask(t("Delete this account, its name and all its online saves? This cannot be undone."), async () => {
				await service.call("admin_delete", { p_player: id });
				sheet.close();
				show();
			}), "danger")))));
	if (!sheet.open) sheet.showModal();
}

// The ids of the worlds, as the game orders them; one it does not know comes last.
function inOrder(worlds) {
	const known = Object.keys(names.worlds).filter((id) => id in worlds);
	return [...known, ...Object.keys(worlds).filter((id) => !known.includes(id))];
}

function facts(summary) {
	const rows = [[t("Class"), names.classes[summary.class] ?? "—"], [t("Fights"), number(summary.fights)], [t("Bosses beaten"), number(summary.beaten)], [t("Pieces"), number(summary.pieces)],
		...inOrder(summary.worlds ?? {}).map((id) => [names.worlds[id] ?? id, t("Level {0}", number(summary.worlds[id]))])];
	return list(rows);
}

const list = (rows) => el("dl", { class: "facts" }, rows.map(([name, value]) => el("div", {}, el("dt", {}, name), el("dd", {}, value))));

function clock(milliseconds) {
	const seconds = Math.floor(milliseconds / 1000);
	return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

// Thirty days ending today, the ones without a visit included.
function lastDays(known) {
	const today = Math.floor(Date.now() / 864e5);
	return Array.from({ length: 30 }, (_, index) => known.find((one) => one.day === today - 29 + index) ?? { day: today - 29 + index, seconds: 0, visits: 0 });
}

// What a chart shows: whole things, or seconds told in minutes.
const things = { unit: 1, say: number, halves: [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 100000, 1e9] };
const minutes = { unit: 60, say: duration, halves: [5, 10, 15, 30, 60, 120, 180, 360, 720, 1e9] };

// One value a day, in columns. The scale tops at a round number, written once;
// a column says its day and its value under the pointer or the finger.
function chart(title, days, value, kind = things) {
	const values = days.map((one) => value(one) / kind.unit);
	const most = Math.max(...values);
	const top = kind.halves.find((one) => one * 2 >= most) * 2;
	const said = el("span", { class: "said", hidden: true });
	const plot = el("div", { class: "plot", onpointerleave: () => (said.hidden = true) },
		[1, .5].map((share) => {
			const line = el("span", { class: "line" }, el("span", {}, kind.say(top * share * kind.unit)));
			line.style.bottom = share * 100 + "%";
			return line;
		}),
		days.map((one, index) => {
			const mark = el("i");
			mark.style.height = (values[index] ? Math.max(values[index] / top * 100, 1.5) : 0) + "%";
			const say = () => {
				said.replaceChildren(el("b", {}, value(one) ? kind.say(value(one)) : "0"), " " + (index === days.length - 1 ? t("today, so far") : dayName(one.day)));
				said.hidden = false;
				said.style.left = (index + .5) / days.length * 100 + "%";
				said.style.transform = `translateX(${-(index + .5) / days.length * 100}%)`;
			};
			return el("span", { class: "day", onpointerenter: say, onpointerdown: say }, mark);
		}), said);
	return el("figure", { class: "chart" }, el("figcaption", {}, title), plot,
		el("div", { class: "ends" }, el("span", {}, dayName(days[0].day)), el("span", {}, t("today"))));
}

// Figures ------------------------------------------------------------------------------

function showFigures() {
	draw("admin_stats", {}, (data) => {
		const megabytes = (data.saves_bytes / 1e6).toLocaleString(language, { maximumFractionDigits: 1 });
		const sum = (key) => data.days.reduce((total, one) => total + Number(one[key]), 0);
		const played = (one) => over(one.seconds, one.players);
		const length = (one) => over(one.seconds, one.visits);
		const numbers = [[t("Accounts"), number(data.players)], [t("Active today"), number(data.today)], [t("Active this week"), number(data.week)], [t("Active this month"), number(data.month)], [t("Room taken by the saves"), t("{0} MB of 500", megabytes)]];
		const averages = [[t("Play time per player and day"), duration(over(sum("seconds"), sum("players")))], [t("Length of a visit"), duration(over(sum("seconds"), sum("visits")))],
			[t("Share of the time in fights"), Math.round(over(sum("fight_seconds"), sum("seconds")) * 100) + " %"]];
		const figures = (rows) => el("dl", { class: "numbers" }, rows.map(([name, value]) => el("div", {}, el("dt", {}, name), el("dd", {}, value))));
		const bosses = data.bosses.map((one) => ({ ...one, fights: Number(one.victories) + Number(one.defeats) })).filter((one) => one.fights > 0)
			.map((one) => ({ ...one, lost: Number(one.defeats) / one.fights })).sort((a, b) => b.lost - a.lost || b.fights - a.fights);
		const worlds = Object.groupBy ? Object.groupBy(data.worlds, (one) => one.world) : data.worlds.reduce((all, one) => ({ ...all, [one.world]: [...(all[one.world] ?? []), one] }), {});
		content.replaceChildren(
			figures(numbers),
			el("section", { class: "block" }, el("h2", {}, t("The last thirty days")), figures(averages),
				el("div", { class: "charts" },
					chart(t("Active players"), data.days, (one) => one.players), chart(t("Visits"), data.days, (one) => one.visits),
					chart(t("Play time per player"), data.days, played, minutes), chart(t("Length of a visit"), data.days, length, minutes),
					chart(t("Players of the daily challenge"), data.days, (one) => one.daily), chart(t("New accounts"), data.days, (one) => one.joined)),
				el("p", {}, Number(data.back.joined) ? t("Of the {0} players who arrived between a week and two months ago, {1} came back the next day and {2} within the week.", number(data.back.joined), number(data.back.next_day), number(data.back.week)) : t("Who comes back after a week: known once the first players have been there that long.")),
				el("details", {}, el("summary", {}, t("Day by day, in a table")), table([t("Day"), [t("Active players")], [t("Visits")], [t("Play time per player")], [t("Length of a visit")], [t("Daily challenge")], [t("New accounts")]],
					[...data.days].reverse().map((one) => el("tr", {}, el("td", {}, dayName(one.day)), [number(one.players), number(one.visits), duration(played(one)), duration(length(one)), number(one.daily), number(one.joined)].map((text) => el("td", { class: "number" }, text)))))),
				el("p", { class: "small" }, t("A visit is the game opened; after half an hour away, the next one begins. Only the time with the game on the screen counts, and only players with an account. Days are UTC days."))),
			el("section", { class: "block" }, el("h2", {}, t("Which bosses win")), bosses.length ? table([t("Boss"), [t("Fought by")], [t("Victories")], [t("Defeats")], t("Lost")], bosses.map((one) => el("tr", {},
				bossCell(one.boss),
				el("td", { class: "number" }, number(one.players)), el("td", { class: "number" }, number(one.victories)), el("td", { class: "number" }, number(one.defeats)),
				el("td", {}, el("div", { class: "rate" }, el("span", {}, Math.round(one.lost * 100) + " %"), bar(one.lost)))))) : el("p", {}, t("Nothing yet."))),
			el("section", { class: "block" }, el("h2", {}, t("How far players are")), Object.keys(worlds).length ? table([t("World"), t("Players per highest level")], inOrder(worlds).map((id) => el("tr", {}, el("td", {}, names.worlds[id] ?? id), el("td", {}, columns(worlds[id]))))) : el("p", {}, t("Nothing yet."))),
			el("section", { class: "block" }, el("h2", {}, t("Versions installed")), el("dl", { class: "facts" }, Object.entries(data.versions).map(([version, count]) => el("div", {}, el("dt", {}, version || t("unknown")), el("dd", {}, number(count)))))),
			el("p", { class: "small" }, t("Counted from what the phones send: good to balance the game, not a proof.")));
	});
}

// Opinions -----------------------------------------------------------------------------

// As the game's five buttons, from -2 to 2.
const scores = [["− −", t("Very bad")], ["−", t("Bad")], ["− / +", t("So-so")], ["+", t("Good")], ["+ +", t("Very good")]];
const modes = { fight: t("Fight"), pilgrimage: t("Pilgrimage"), rush: "Boss Rush", daily: t("Daily challenge"), trial: t("Debug mode") };

// An average, always with its sign: "+0.8", "−1.2".
function signed(value) {
	if (value === null || value === undefined) return "—";
	const rounded = Math.round(Number(value) * 10) / 10;
	const text = Math.abs(rounded).toLocaleString(language, { minimumFractionDigits: 1 });
	return (rounded < 0 ? "−" : rounded > 0 ? "+" : "") + text;
}

const bossCell = (boss) => el("td", {}, names.bosses[boss] ?? boss, el("span", { class: "under" }, names.worlds[boss.split("/")[0]] ?? ""));

// How the answers share out, from the worst to the best, with their number.
function spread(counts) {
	return el("div", { class: "spread" }, counts.map((count, index) => {
		if (!Number(count)) return null;
		const part = el("i", { class: "score" + index, title: `${scores[index][1]} : ${number(count)}` }, number(count));
		part.style.flexGrow = count;
		return part;
	}));
}

function showOpinions() {
	draw("admin_opinions", { p_version: version }, (data) => {
		const choice = el("select", { onchange: () => {
			version = choice.value;
			showOpinions();
		} }, el("option", { value: "" }, t("All versions")), data.versions.map((one) => el("option", { value: one }, one || t("unknown"))));
		choice.value = version;
		const given = data.bosses.reduce((total, one) => total + Number(one.given), 0);
		content.replaceChildren(
			el("div", { class: "search" }, el("label", {}, t("Version"), choice)),
			el("section", { class: "block" }, el("h2", {}, t("What players think of the bosses")),
				el("p", {}, given === 1 ? t("1 opinion, the least liked boss first.") : t("{0} opinions, the least liked bosses first.", number(given))),
				given ? [el("ul", { class: "legend" }, scores.map(([sign, label], index) => el("li", {}, el("i", { class: "score" + index }), `${sign}  ${label}`))),
					table([t("Boss"), [t("Average")], t("Answers"), [t("Players")], [t("After a victory")], [t("After a defeat")]], data.bosses.map((one) => el("tr", {},
						bossCell(one.boss), el("td", { class: "number strong" }, signed(one.average)), el("td", {}, spread(one.scores)), el("td", { class: "number" }, number(one.players)),
						el("td", { class: "number" }, signed(one.after_victory)), el("td", { class: "number" }, signed(one.after_defeat)))))] : null,
				el("p", { class: "small" }, t("From −2 to +2, asked on the result of each fight. A player who fights the same boss often can answer often."))),
			data.last.length ? el("section", { class: "block" }, el("h2", {}, t("The latest answers")), table([t("Opinion"), t("Boss"), t("Player"), [t("Level")], t("Result"), t("Mode"), t("Class"), t("Version"), t("When")], data.last.map((one) => el("tr", {},
				el("td", { class: "opinion" }, el("i", { class: "score" + (Number(one.score) + 2) }), scores[Number(one.score) + 2][0]), bossCell(one.boss),
				el("td", {}, el("button", { type: "button", class: "link", onclick: () => openPlayer(one.user_id) }, one.name || t("No name yet"))),
				el("td", { class: "number" }, number(one.level)), el("td", {}, one.won ? t("Victory") : t("Defeat")), el("td", {}, modes[one.mode] ?? one.mode),
				el("td", {}, names.classes[one.class_id] ?? "—"), el("td", {}, one.game_version || "—"), el("td", { title: moment(one.given_at) }, ago(one.given_at)))))) : "");
	});
}

function bar(share) {
	const node = el("i");
	node.style.width = Math.round(share * 100) + "%";
	return node;
}

function columns(levels) {
	const most = Math.max(...levels.map((one) => one.players));
	return el("div", { class: "levels" }, Array.from({ length: 12 }, (_, index) => {
		const count = levels.find((one) => Number(one.level) === index + 1)?.players ?? 0;
		const node = el("i", { title: t("Level {0}", index + 1) });
		node.style.height = (count / most) * 34 + "px";
		return el("span", {}, count ? String(count) : "", node, String(index + 1));
	}));
}

// ------------------------------------------------------------------------------------------

document.title = "Boss Rusher — " + t("Console");
if (!service.isSet()) main.replaceChildren(el("p", { class: "gate" }, t("The online service is not set up yet: fill in site/config.js.")));
else if (service.hasSession()) enter().catch((error) => gate(error instanceof service.Refused ? reason(error) : ""));
else gate();
