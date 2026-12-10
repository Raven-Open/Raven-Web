// Applies the saved theme before first paint to avoid a flash. Kept as a static
// file so the CSP's script-src needs no 'unsafe-inline'.
(function () {
	try {
		var pref = localStorage.getItem('raven-theme');
		if (pref === 'light' || pref === 'dark') {
			document.documentElement.setAttribute('data-theme', pref);
		}
	} catch (e) {}
})();
