// Applies the saved theme and color palette before first paint to avoid a flash, and points
// the theme-color meta at the same surface so the status bar and launch color match
// (DESIGN.md §11). Kept as a static file so the CSP's script-src needs no 'unsafe-inline'.
(function () {
	// Each palette's --color-background in tokens.css; theme.svelte.ts has the same map.
	var THEME_COLORS = {
		default: { light: '#FDF8F8', dark: '#141313' },
		blue: { light: '#FDF8F8', dark: '#0E151F' },
		green: { light: '#FDF8F8', dark: '#111613' }
	};
	try {
		var root = document.documentElement;
		var pref = localStorage.getItem('raven-theme');
		var explicit = pref === 'light' || pref === 'dark';
		if (explicit) {
			root.setAttribute('data-theme', pref);
			root.style.colorScheme = pref;
		}
		var palette = localStorage.getItem('raven-palette');
		var hasPalette = palette === 'blue' || palette === 'green';
		if (hasPalette) root.setAttribute('data-palette', palette);

		var colors = THEME_COLORS[hasPalette ? palette : 'default'];
		var metas = document.querySelectorAll('meta[name="theme-color"]');
		for (var i = 0; i < metas.length; i++) {
			if (explicit) {
				metas[i].setAttribute('content', colors[pref]);
				metas[i].removeAttribute('media');
			} else {
				// Following the OS: app.html's light meta, then its dark one, keep their media queries.
				metas[i].setAttribute('content', i === 1 ? colors.dark : colors.light);
			}
		}
	} catch (e) {}
})();
