(function () {
	"use strict";

	var doc = document.documentElement;

	// "Last updated" from the document's modification date
	var modified = new Date(document.lastModified);
	if (!isNaN(modified.getTime())) {
		var isoFormat = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Shanghai" });
		var longFormat = new Intl.DateTimeFormat("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "Asia/Shanghai" });
		document.querySelectorAll("[data-last-updated]").forEach(function (el) {
			el.dateTime = isoFormat.format(modified);
			el.textContent = longFormat.format(modified);
		});
	}

	// Back-to-top button
	var topBtn = document.querySelector(".to-top");
	if (topBtn) {
		var onScroll = function () {
			topBtn.classList.toggle("is-visible", window.scrollY > 600);
		};
		window.addEventListener("scroll", onScroll, { passive: true });
		onScroll();
		topBtn.addEventListener("click", function () {
			window.scrollTo({ top: 0 });
		});
	}

	// Highlight the nav link for the section in view
	var navLinks = Array.prototype.slice.call(document.querySelectorAll(".bar-nav a[href^='#']"));
	if (navLinks.length && "IntersectionObserver" in window) {
		var byId = {};
		navLinks.forEach(function (a) {
			byId[a.getAttribute("href").slice(1)] = a;
		});
		var spy = new IntersectionObserver(function (entries) {
			entries.forEach(function (entry) {
				if (!entry.isIntersecting) return;
				navLinks.forEach(function (a) { a.classList.remove("is-active"); });
				byId[entry.target.id].classList.add("is-active");
			});
		}, { rootMargin: "-35% 0px -55% 0px" });
		Object.keys(byId).forEach(function (id) {
			var el = document.getElementById(id);
			if (el) spy.observe(el);
		});
	}

	// Fade sections in as they enter the viewport
	// (content stays visible if this script never runs)
	var reveals = document.querySelectorAll(".reveal");
	if ("IntersectionObserver" in window) {
		doc.classList.add("reveal-ready");
		var revealer = new IntersectionObserver(function (entries) {
			entries.forEach(function (entry) {
				if (!entry.isIntersecting) return;
				entry.target.classList.add("is-in");
				revealer.unobserve(entry.target);
			});
		}, { rootMargin: "0px 0px -8% 0px" });
		reveals.forEach(function (el) { revealer.observe(el); });
	}

	// Publication filters
	var buttons = Array.prototype.slice.call(document.querySelectorAll(".filters button"));
	var pubs = Array.prototype.slice.call(document.querySelectorAll(".pub"));
	var empty = document.querySelector(".pub-empty");
	buttons.forEach(function (btn) {
		btn.addEventListener("click", function () {
			var filter = btn.getAttribute("data-filter");
			buttons.forEach(function (b) { b.setAttribute("aria-pressed", String(b === btn)); });
			var shown = 0;
			pubs.forEach(function (p) {
				var tags = p.getAttribute("data-tags").split(" ");
				var on = filter === "all" || tags.indexOf(filter) !== -1;
				p.hidden = !on;
				if (on) shown++;
			});
			if (empty) empty.hidden = shown > 0;
		});
	});

	// GitHub star counts next to "Code" links, cached for 12 hours
	var TTL = 12 * 60 * 60 * 1000;

	function readCache(key) {
		try {
			var data = JSON.parse(localStorage.getItem(key));
			return data && Date.now() - data.ts < TTL ? data.value : null;
		} catch (e) {
			return null;
		}
	}

	function writeCache(key, value) {
		try {
			localStorage.setItem(key, JSON.stringify({ ts: Date.now(), value: value }));
		} catch (e) {}
	}

	function formatStars(n) {
		if (n < 1000) return String(n);
		var k = Math.round(n / 100) / 10;
		return (k % 1 === 0 ? k.toFixed(0) : k.toFixed(1)) + "k";
	}

	var repos = {};
	document.querySelectorAll("a[data-stars]").forEach(function (a) {
		var url;
		try { url = new URL(a.href); } catch (e) { return; }
		if (url.hostname !== "github.com") return;
		var parts = url.pathname.split("/").filter(Boolean);
		if (parts.length < 2) return;
		var key = parts[0] + "/" + parts[1];
		(repos[key] = repos[key] || []).push(a);
	});

	// data-stars="N" holds a snapshot count, shown at once and kept when the unauthenticated
	// GitHub API (60 requests per hour per IP) is rate-limited; a live count replaces it.
	Object.keys(repos).forEach(function (key) {
		var cacheKey = "gh_repo_" + key.replace("/", "_");
		var render = function (stars) {
			repos[key].forEach(function (a) {
				var badge = a.querySelector(".stars");
				if (!badge) {
					badge = document.createElement("span");
					badge.className = "stars";
					a.appendChild(badge);
				}
				badge.textContent = "★ " + formatStars(stars);
			});
		};
		var snapshot = parseInt(repos[key][0].getAttribute("data-stars"), 10);
		if (!isNaN(snapshot)) render(snapshot);
		var cached = readCache(cacheKey);
		if (typeof cached === "number") {
			render(cached);
			return;
		}
		fetch("https://api.github.com/repos/" + key, { headers: { Accept: "application/vnd.github+json" } })
			.then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
			.then(function (j) {
				if (typeof j.stargazers_count !== "number") return;
				writeCache(cacheKey, j.stargazers_count);
				render(j.stargazers_count);
			})
			.catch(function () {});
	});
})();
