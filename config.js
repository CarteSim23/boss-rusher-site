// The only file to fill in. Nothing here is secret: the key is the
// "publishable" one, the same as in online/online_config.gd.

export const SERVICE = {
	url: "https://pzknovrkzcmfwpsawwsq.supabase.co",
	key: "sb_publishable_HN6jpSElvz4UFVXIjzlBeg_c4c5HCZb",
};

// Who answers for the game and for its players' data. Both are PUBLIC, shown on
// privacy.html and delete-account.html, which are not to be published without them
// (tools/update/update.sh refuses).
export const CONTACT = {
	name: "Carte_Sim23",
	email: "carte.sim23.htk@gmail.com",
};

// The copy offered for download. "file" is the full address of the .apk; empty,
// the page says that it is coming.
export const GAME = {
	version: "0.12.0",
	date: "2026-12-22",
	megabytes: 339,
	file: "https://github.com/CarteSim23/boss-rusher-site/releases/download/v0.12.0/Boss_Rusher-0.12.0.apk",
};
