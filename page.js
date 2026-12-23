// What the pages about the players' data share: the reader's language and the
// way to the other one, the date in words, and who to write to.

import { CONTACT } from "./config.js";
import { asked, language, t, translatePage } from "./texts.js";

translatePage();

const other = document.getElementById("other-language");
other.lang = language === "fr" ? "en" : "fr";
other.href = "?lang=" + other.lang;
other.textContent = language === "fr" ? "English" : "Français";
// A language asked for is kept from one page to the next.
if (asked) {
	for (const link of document.querySelectorAll('a[href$=".html"]')) link.search = "?lang=" + language;
}

for (const time of document.querySelectorAll("time")) {
	time.textContent = new Date(time.dateTime + "T12:00:00").toLocaleDateString(language, { day: "numeric", month: "long", year: "numeric" });
}

for (const node of document.querySelectorAll("[data-contact]")) {
	const value = CONTACT[node.dataset.contact];
	node.textContent = value || "…";
	if (value && node.dataset.contact === "email") {
		node.href = "mailto:" + value + (node.dataset.subject ? "?subject=" + encodeURIComponent(t("Delete my Boss Rusher account")) : "");
	}
}
for (const node of document.querySelectorAll("[data-unset]")) node.hidden = Boolean(CONTACT.name && CONTACT.email);
