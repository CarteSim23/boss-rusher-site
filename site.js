import { GAME } from "./config.js";
import { language, t, translatePage } from "./texts.js";

const link = document.getElementById("download");
if (GAME.file) {
	link.dataset.text = "Download for Android";
	link.href = GAME.file;
	link.removeAttribute("aria-disabled");
	const day = new Date(GAME.date + "T12:00:00").toLocaleDateString(language, { day: "numeric", month: "long", year: "numeric" });
	document.getElementById("about-file").textContent = t("Version {0}, {1}, about {2} MB. Android phones only.", GAME.version, day, GAME.megabytes);
}
translatePage();
