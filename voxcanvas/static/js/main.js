(() => {
  "use strict";

  const CATEGORIES = [
    {
      key: "single",
      label: "Single-span",
      hint: "Insert, delete, or substitute at one location",
      color: "var(--single)",
      desc: "Single-span editing inserts, deletes, or substitutes words at one location. The pairs are reversed: the source is resynthesized by F5-TTS and the target is the real recording, so the instruction is the inverse of the synthesized edit.",
      subtypes: [
        ["insert", "Insertion"],
        ["delete", "Deletion"],
        ["substitute", "Substitution"],
      ],
    },
    {
      key: "multi",
      label: "Multi-span",
      hint: "2 to 6 edits in one instruction",
      color: "var(--multi)",
      desc: "Multi-span editing applies two to six non-overlapping insertions, deletions, and substitutions with a single instruction. Like single-span pairs, they are reversed so that the target is real speech.",
      subtypes: [],
    },
    {
      key: "locref",
      label: "Location-reference",
      hint: "Ordinal, all, boundary, and time references",
      color: "var(--locref)",
      desc: "Location-reference instructions specify where to edit by occurrence (the n-th or every occurrence of a word), sentence boundary, or time. These pairs keep the forward direction: real recording as source, edited speech as target.",
      subtypes: [
        ["ordinal", "Ordinal"],
        ["all", "All occurrences"],
        ["boundary", "Sentence boundary"],
        ["time", "Time"],
      ],
    },
    {
      key: "nv",
      label: "Paralinguistic",
      hint: "Insert or delete 39 nonverbal events",
      color: "var(--nv)",
      desc: "Paralinguistic editing inserts or deletes nonverbal vocalizations such as laughter, breathing, sighs, and coughs. The recording with the event is always real; the version without it is resynthesized.",
      subtypes: [
        ["insert", "Insertion"],
        ["delete", "Deletion"],
      ],
    },
  ];
  const OP_LABELS = { insert: "Insertion", delete: "Deletion", substitute: "Substitution" };
  const LANG_LABELS = { en: "EN", zh: "中文" };
  const REGION_COLORS = {
    src: { span: "rgba(225, 29, 72, 0.16)", marker: "#e11d48" },
    tgt: { span: "rgba(22, 163, 74, 0.18)", marker: "#16a34a" },
  };
  const MIN_SPAN_SEC = 0.02; // shorter edit regions (pure insertion points) are drawn as markers
  const ICONS =
    '<svg class="icon-play" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M8 5.5v13l11-6.5z"/></svg>' +
    '<svg class="icon-pause" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>';

  const samples = window.VOXCANVAS_SAMPLES;
  const state = { category: CATEGORIES[0].key, subtype: CATEGORIES[0].subtypes[0][0], lang: "all" };
  let players = [];
  let current = null;
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        initCard(entry.target);
      }
    },
    { rootMargin: "300px 0px" },
  );

  const $ = (sel) => document.querySelector(sel);
  const escapeHtml = (s) =>
    s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const formatTime = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
  const category = () => CATEGORIES.find((c) => c.key === state.category);
  const markPressed = (container, attr, value) =>
    container.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset[attr] === value)));

  function visibleSamples() {
    const order = { en: 0, zh: 1 };
    return samples
      .filter(
        (s) =>
          s.category === state.category &&
          (!state.subtype || s.subtype === state.subtype) &&
          (state.lang === "all" || s.lang === state.lang),
      )
      .sort((a, b) => order[a.lang] - order[b.lang]);
  }

  function renderSubtabs() {
    $("#sub-tabs").innerHTML = category()
      .subtypes.map(
        ([key, label]) =>
          `<button type="button" class="subtab" data-subtype="${key}" aria-pressed="${key === state.subtype}">${label}</button>`,
      )
      .join("");
    $("#category-desc").textContent = category().desc;
  }

  function renderText(segments) {
    return segments
      .map(([text, kind]) => (kind ? `<span class="${kind}">${escapeHtml(text)}</span>` : escapeHtml(text)))
      .join("");
  }

  function renderTrack(side, role) {
    const origin = side.real ? "real recording" : "resynthesized";
    const name = role === "src" ? "Source" : "Target";
    return `<div class="track" data-role="${role}">
      <div class="track-label">${name}<span class="origin">${origin}</span>
        <span class="time">${formatTime(side.duration)}</span></div>
      <button type="button" class="play" disabled aria-label="Play ${name.toLowerCase()}" aria-pressed="false">${ICONS}</button>
      <div class="wave"></div>
      <p class="transcript">${renderText(side.text)}</p>
    </div>`;
  }

  function renderCards() {
    destroyPlayers();
    const grid = $("#sample-grid");
    const list = visibleSamples();
    if (!list.length) {
      grid.innerHTML = '<p class="empty">No samples for this selection.</p>';
      return;
    }
    const { label, color } = category();
    grid.innerHTML = list
      .map((s) => {
        const chips = [`<span class="chip cat">${label}</span>`];
        if (s.category === "locref") chips.push(`<span class="chip">${OP_LABELS[s.op]}</span>`);
        chips.push(`<span class="chip">${LANG_LABELS[s.lang]}</span>`);
        if (s.note) chips.push(`<span class="chip meta">${escapeHtml(s.note)}</span>`);
        return `<article class="card" data-id="${s.id}" style="--cat:${color}" lang="${s.lang}">
          <div class="card-head">${chips.join("")}</div>
          <p class="instruction">${escapeHtml(s.instruction)}</p>
          ${renderTrack(s.src, "src")}
          ${renderTrack(s.tgt, "tgt")}
        </article>`;
      })
      .join("");
    grid.querySelectorAll(".card").forEach((card) => observer.observe(card));
  }

  function initCard(card) {
    const sample = samples.find((s) => s.id === card.dataset.id);
    for (const role of ["src", "tgt"]) {
      players.push(createPlayer(card.querySelector(`.track[data-role="${role}"]`), sample[role], role));
    }
  }

  function createPlayer(track, side, role) {
    const button = track.querySelector(".play");
    const timeLabel = track.querySelector(".time");
    const regions = WaveSurfer.Regions.create();
    const ws = WaveSurfer.create({
      container: track.querySelector(".wave"),
      url: side.audio,
      height: 56,
      sampleRate: 16000, // default 8 kHz decoding would leave the upper half of the 0-8 kHz spectrogram empty
      waveColor: "#cbd5e1",
      progressColor: getComputedStyle(track).getPropertyValue("--cat").trim(),
      cursorColor: "#0f172a",
      cursorWidth: 1,
      barWidth: 2,
      barGap: 1,
      barRadius: 2,
      dragToSeek: true,
      plugins: [
        regions,
        WaveSurfer.Spectrogram.create({ labels: false, height: 80, scale: "mel", frequencyMax: 8000, fftSamples: 512 }),
      ],
    });
    const setPlaying = (playing) => {
      button.classList.toggle("is-playing", playing);
      button.setAttribute("aria-pressed", String(playing));
    };
    ws.on("decode", (duration) => {
      const colors = REGION_COLORS[role];
      for (const [start, end] of side.regions) {
        const span = end - start > MIN_SPAN_SEC;
        regions.addRegion({ start, end: span ? end : undefined, color: span ? colors.span : colors.marker, drag: false, resize: false });
      }
      timeLabel.textContent = formatTime(duration);
      button.disabled = false;
    });
    ws.on("timeupdate", (t) => {
      timeLabel.textContent = `${formatTime(t)} / ${formatTime(ws.getDuration())}`;
    });
    ws.on("play", () => {
      if (current && current !== ws) current.pause();
      current = ws;
      setPlaying(true);
    });
    ws.on("pause", () => setPlaying(false));
    ws.on("finish", () => setPlaying(false));
    regions.on("region-clicked", (region, event) => {
      event.stopPropagation();
      region.play(true);
    });
    button.addEventListener("click", () => ws.playPause());
    return ws;
  }

  function destroyPlayers() {
    observer.disconnect();
    for (const ws of players) ws.destroy();
    players = [];
    current = null;
  }

  $("#category-tabs").innerHTML = CATEGORIES.map(
    (c) =>
      `<button type="button" class="tab" data-category="${c.key}" style="--cat:${c.color}" aria-pressed="${c.key === state.category}">` +
      `<span class="tab-label">${c.label}</span><span class="tab-sub">${c.hint}</span></button>`,
  ).join("");

  $("#category-tabs").addEventListener("click", (e) => {
    const tab = e.target.closest(".tab");
    if (!tab || tab.dataset.category === state.category) return;
    state.category = tab.dataset.category;
    state.subtype = category().subtypes.length ? category().subtypes[0][0] : null;
    markPressed($("#category-tabs"), "category", state.category);
    renderSubtabs();
    renderCards();
  });

  $("#sub-tabs").addEventListener("click", (e) => {
    const tab = e.target.closest(".subtab");
    if (!tab || tab.dataset.subtype === state.subtype) return;
    state.subtype = tab.dataset.subtype;
    markPressed($("#sub-tabs"), "subtype", state.subtype);
    renderCards();
  });

  $("#lang-filter").addEventListener("click", (e) => {
    const button = e.target.closest("button");
    if (!button || button.dataset.lang === state.lang) return;
    state.lang = button.dataset.lang;
    markPressed($("#lang-filter"), "lang", state.lang);
    renderCards();
  });

  $("#copy-citation").addEventListener("click", (e) => {
    const code = $("#citation-text");
    const done = () => {
      e.target.textContent = "Copied";
      setTimeout(() => (e.target.textContent = "Copy"), 1500);
    };
    // navigator.clipboard only exists on https/localhost (and may be denied); fall back to a selection copy
    const copyBySelection = () => {
      const range = document.createRange();
      range.selectNodeContents(code);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
      document.execCommand("copy");
      done();
    };
    if (navigator.clipboard) {
      navigator.clipboard.writeText(code.textContent).then(done, copyBySelection);
    } else {
      copyBySelection();
    }
  });

  renderSubtabs();
  renderCards();
})();
