// Applies the saved theme before first paint to avoid a flash, and points the
// theme-color meta at the same surface so the status bar and launch color match
// (DESIGN.md §11). Kept as a static file so the CSP's script-src needs no 'unsafe-inline'.
(function () {
	try {
		var pref = localStorage.getItem('raven-theme');
		if (pref === 'light' || pref === 'dark') {
			document.documentElement.setAttribute('data-theme', pref);
			document.documentElement.style.colorScheme = pref;
			var color = pref === 'dark' ? '#141313' : '#FDF8F8';
			var metas = document.querySelectorAll('meta[name="theme-color"]');
			for (var i = 0; i < metas.length; i++) {
				metas[i].setAttribute('content', color);
				metas[i].removeAttribute('media');
			}
		}
	} catch (e) {}
})();
