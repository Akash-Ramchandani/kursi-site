/* Kursi & Co. — single page app (Alpine.js). Static demo: chair data comes from js/data.js.
   Nothing is sent anywhere. Forms only show a pretend "sent" screen. */
(() => {
  "use strict";

  const KEY = "kursi.";
  const ROOMS = ["Lounge", "Dining", "Office", "Bar", "Outdoor"];
  const MATERIALS = ["Wood", "Cane", "Fabric", "Metal"];
  const PRICE_BANDS = [
    ["any", "Any price"],
    ["u10", "Under ₹10,000"],
    ["m", "₹10,000 to ₹20,000"],
    ["o20", "Over ₹20,000"],
  ];
  const PROJECTS = ["Café or restaurant", "Hotel", "Office", "Shop or showroom", "Other"];
  const ROOM_ART = {
    Lounge: "img/chairs/aaram-lounge/0-hero.webp", Dining: "img/chairs/sutra-dining/0-hero.webp", Office: "img/chairs/ojas-task/0-hero.webp",
    Bar: "img/chairs/mira-bar/0-hero.webp", Outdoor: "img/chairs/veranda-outdoor/0-hero.webp",
  };
  const ROOM_TINT = { Lounge: "#E3EAE4", Dining: "#EFE6D8", Office: "#E6E8EA", Bar: "#F1E2D9", Outdoor: "#E2EAE6" };
  const FALLBACK_STORE = {
    name: "Kursi & Co.", tagline: "Chairs, made to be sat in",
    hours: "",
  };

  // ---------- small helpers
  const inr = (n) => "₹" + Math.round(Number(n) || 0).toLocaleString("en-IN");
  const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(KEY + k)); return v ?? d; } catch { return d; } };
  const keep = (k, v) => { try { localStorage.setItem(KEY + k, JSON.stringify(v)); } catch { /* private mode */ } };
  const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const hex2rgb = (h) => { const n = parseInt(String(h || "#888888").replace("#", ""), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const mix = (a, b, t) => {
    const x = hex2rgb(a), y = hex2rgb(b);
    return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("");
  };
  const shades = (hex) => ({
    main: hex, dark: mix(hex, "#000000", 0.1), deep: mix(hex, "#000000", 0.17),
    light: mix(hex, "#FFFFFF", 0.13), hi: mix(hex, "#FFFFFF", 0.28), bg: mix(hex, "#F5F1EA", 0.78),
  });

  // Lucide icons (subset in vendor/icons.js) -> inline SVG string
  const icon = (name, cls = "size-5", stroke = 1.8) => {
    const node = (window.KURSI_ICONS || {})[name];
    if (!node) return "";
    const inner = node.map(([tag, attrs]) => "<" + tag + " " + Object.entries(attrs).map(([k, v]) => `${k}="${v}"`).join(" ") + "/>").join("");
    return `<svg xmlns="http://www.w3.org/2000/svg" class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
  };

  // ---------- routing: #/path?query
  const parseHash = () => {
    const raw = (location.hash || "#/").replace(/^#/, "") || "/";
    const [path, qs] = raw.split("?");
    const parts = path.split("/").filter(Boolean);
    const query = Object.fromEntries(new URLSearchParams(qs || ""));
    const r = { name: "home", params: {}, query, path };
    if (!parts.length) return r;
    const [a, b] = parts;
    if (a === "chairs") return { ...r, name: "chairs" };
    if (a === "chair" && b) return { ...r, name: "chair", params: { slug: b } };
    if (a === "compare") return { ...r, name: "compare" };
    if (a === "enquiry") return { ...r, name: b === "sent" ? "enquirySent" : "enquiry" };
    if (a === "trade") return { ...r, name: "trade" };
    if (a === "quote") return { ...r, name: b === "sent" ? "quoteSent" : "quote" };
    if (["about", "showroom", "contact"].includes(a)) return { ...r, name: a };
    return { ...r, name: "notFound" };
  };

  const TITLES = {
    home: "Chairs for homes, cafés and offices", chairs: "All chairs", compare: "Compare chairs",
    enquiry: "Your enquiry list", enquirySent: "Enquiry sent", trade: "Trade programme",
    quote: "Wholesale quote", quoteSent: "Quote request sent", about: "About us",
    showroom: "Visit the showroom", contact: "Contact", notFound: "Page not found",
  };

  // Demo only: pretend to send. Makes a reference number, sends nothing.
  const fakeSend = () => new Promise((resolve) => setTimeout(() => resolve({ id: Math.random().toString(36).slice(2, 10) }), 600));

  // ---------- the app
  window.kursi = () => ({
    // data
    chairs: [],
    store: { ...FALLBACK_STORE },
    loading: true,
    loadError: "",
    // ui state
    route: parseHash(),
    mode: load("mode", "retail"),
    menuOpen: false,
    toast: "",
    toastTimer: null,
    // lists kept on this device
    enquiry: load("enquiry", []),
    compare: load("compare", []),
    quote: Object.assign({ lines: [], step: 1, business: "", contact_name: "", phone: "", email: "", gstin: "", project_type: PROJECTS[0], city: "", needed_by: "", own_fabric: false, notes: "" }, load("quote", {}), { errors: {}, sending: false, sendError: "" }),
    // catalogue filters
    f: { room: "All", mat: "Any", price: "any", sort: "pop" },
    // chair page
    pv: { colour: 0, slide: 0, qty: 1, added: false },
    // forms
    enq: { name: "", phone: "", email: "", city: "", notes: "", errors: {}, sending: false, sendError: "" },
    contact: { name: "", contact: "", topic: "Retail order", message: "", errors: {}, sending: false, sent: false, sendError: "" },
    lastRef: load("lastRef", ""),

    // constants for templates
    ROOMS, MATERIALS, PRICE_BANDS, PROJECTS, ROOM_ART, ROOM_TINT,
    inr, icon,

    async init() {
      window.addEventListener("hashchange", () => this.onRoute());
      this.$watch("mode", (v) => keep("mode", v));
      this.$watch("enquiry", (v) => keep("enquiry", v));
      this.$watch("compare", (v) => keep("compare", v));
      this.$watch("quote", (q) => {
        const { errors, sending, sendError, ...rest } = q;
        keep("quote", rest);
      });
      this.applyRouteState();
      await this.loadData();
      this.$nextTick(() => this.afterRender(true));
    },

    async loadData() {
      this.loading = true;
      this.loadError = "";
      try {
        const data = window.KURSI_DATA;
        if (!data || !Array.isArray(data.chairs)) throw new Error("no data");
        this.chairs = data.chairs.filter((x) => x.active !== false).slice()
          .sort((a, b) => (a.rank || 0) - (b.rank || 0) || a.name.localeCompare(b.name))
          .map((x) => this.normalise(x));
        this.store = { ...FALLBACK_STORE, ...(data.store || {}) };
        // drop list entries for chairs that no longer exist
        const ok = new Set(this.chairs.map((x) => x.slug));
        this.enquiry = this.enquiry.filter((l) => ok.has(l.slug));
        this.compare = this.compare.filter((s2) => ok.has(s2));
        this.quote.lines = this.quote.lines.filter((l) => ok.has(l.slug));
      } catch (e) {
        this.loadError = "The chair catalogue could not be loaded. Please refresh the page.";
      } finally {
        this.loading = false;
      }
    },

    normalise(x) {
      const tiers = (Array.isArray(x.trade_tiers) ? x.trade_tiers : [])
        .map((t) => ({ min: Number(t.min) || 1, price: Number(t.price) || 0 }))
        .filter((t) => t.price > 0)
        .sort((a, b) => a.min - b.min);
      if (!tiers.length) tiers.push({ min: x.moq || 1, price: x.retail_price });
      const colours = (Array.isArray(x.colours) ? x.colours : []).filter((c) => c && c.hex);
      const photos = (x.photos || []).map((f) => ({ thumb: f, full: f }));
      return {
        ...x, tiers, colours, photos,
        moq: Number(x.moq) || tiers[0].min,
        materials: x.materials || [],
        dimensions: x.dimensions && typeof x.dimensions === "object" ? x.dimensions : {},
        care: x.care && typeof x.care === "object" ? x.care : {},
        tint: x.tint || "#EFE6D8",
        cover: photos[0] ? photos[0].thumb : x.art || "img/chairs/aaram-lounge/0-hero.webp",
      };
    },

    // ---------- routing
    go(path) { if (location.hash !== "#" + path) location.hash = path; else this.onRoute(); },
    onRoute() {
      this.route = parseHash();
      this.menuOpen = false;
      this.applyRouteState();
      window.scrollTo({ top: 0, behavior: "instant" });
      this.$nextTick(() => this.afterRender(false));
    },
    applyRouteState() {
      const r = this.route;
      document.title = (r.name === "chair" && this.chair ? this.chair.name : TITLES[r.name] || "Kursi & Co.") + " · Kursi & Co.";
      if (r.name === "chairs") {
        this.f.room = ROOMS.includes(r.query.room) ? r.query.room : "All";
      }
      if (r.name === "chair") {
        const c = this.bySlug(r.params.slug);
        const tradeQty = c ? c.moq : 10;
        const ci = c ? Math.max(0, c.colours.findIndex((x) => x.name === r.query.colour)) : 0;
        this.pv = { colour: ci, slide: 0, qty: this.mode === "trade" ? tradeQty : 1, added: false };
      }
    },
    is(name) { return this.route.name === name; },

    // ---------- motion and widgets after each screen renders
    afterRender(first) {
      if (this.route.name === "chair") document.title = (this.chair ? this.chair.name : "Chair") + " · Kursi & Co.";
      const main = document.getElementById("main");
      if (!main) return;
      if (!first) main.focus({ preventScroll: true });
      if (window.gsap && !reduceMotion()) {
        const g = window.gsap;
        const items = main.querySelectorAll("[data-reveal]");
        if (items.length) g.fromTo(items, { y: 28, opacity: 0 }, { y: 0, opacity: 1, duration: 0.8, ease: "power3.out", stagger: 0.07, clearProps: "transform,opacity" });
        if (window.ScrollTrigger) {
          g.registerPlugin(window.ScrollTrigger);
          window.ScrollTrigger.getAll().forEach((t) => t.kill());
          main.querySelectorAll("[data-scroll]").forEach((el) => {
            g.fromTo(el, { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: 0.9, ease: "power3.out", clearProps: "transform,opacity", scrollTrigger: { trigger: el, start: "top 88%", once: true } });
          });
        }
      }
    },

    initRow(el) {
      if (!window.Swiper) return;
      this.$nextTick(() => new window.Swiper(el, {
        slidesPerView: 1.15, spaceBetween: 16, grabCursor: true,
        navigation: { nextEl: el.parentElement.querySelector("[data-next]"), prevEl: el.parentElement.querySelector("[data-prev]") },
        breakpoints: { 640: { slidesPerView: 2.1, spaceBetween: 20 }, 1024: { slidesPerView: 3, spaceBetween: 20 } },
      }));
    },

    initGallery(el) {
      if (!window.Swiper) return;
      this.$nextTick(() => {
        const sw = new window.Swiper(el, {
          slidesPerView: 1, speed: 500, grabCursor: true,
          pagination: { el: el.querySelector(".swiper-pagination"), clickable: true },
          on: { slideChange: (s) => { this.pv.slide = s.activeIndex; } },
        });
        el._swiper = sw;
      });
    },
    showSlide(i) {
      const el = document.getElementById("gallery");
      if (el && el._swiper) el._swiper.slideTo(i); else this.pv.slide = i;
    },

    // ---------- catalogue
    bySlug(slug) { return this.chairs.find((c) => c.slug === slug); },
    get chair() { return this.route.name === "chair" ? this.bySlug(this.route.params.slug) : null; },
    get trade() { return this.mode === "trade"; },
    setMode(m) {
      this.mode = m;
      if (this.route.name === "chair" && this.chair) { this.pv.qty = m === "trade" ? this.chair.moq : 1; this.pv.added = false; }
    },
    tierPrice(c, q) {
      let p = c.tiers[0].price;
      for (const t of c.tiers) if (q >= t.min) p = t.price;
      return p;
    },
    unit(c) { return this.trade ? c.tiers[0].price : c.retail_price; },
    priceLabel(c) { return inr(this.unit(c)); },
    priceSub(c) { return this.trade ? `each · min ${c.moq}` : "incl. GST"; },
    saving(c, t) { return Math.round((1 - t.price / c.retail_price) * 100); },
    tierRange(c, i) {
      const t = c.tiers[i], n = c.tiers[i + 1];
      return n ? `${t.min} to ${n.min - 1}` : `${t.min} or more`;
    },
    roomCount(room) {
      const n = this.chairs.filter((c) => c.room === room).length;
      return n + (room === "Bar" ? (n === 1 ? " stool" : " stools") : n === 1 ? " chair" : " chairs");
    },
    get featured() {
      const f = this.chairs.filter((c) => c.featured);
      return (f.length ? f : this.chairs).slice(0, 6);
    },
    get hero() { return this.chairs.find((c) => c.featured && c.renders) || this.chairs[0]; },
    inBand(v) {
      const p = this.f.price;
      return p === "any" || (p === "u10" && v < 10000) || (p === "m" && v >= 10000 && v <= 20000) || (p === "o20" && v > 20000);
    },
    get shown() {
      let list = this.chairs.filter((c) =>
        (this.f.room === "All" || c.room === this.f.room) &&
        (this.f.mat === "Any" || c.materials.includes(this.f.mat)) &&
        this.inBand(this.unit(c)));
      if (this.f.sort === "low") list = list.slice().sort((a, b) => this.unit(a) - this.unit(b));
      if (this.f.sort === "high") list = list.slice().sort((a, b) => this.unit(b) - this.unit(a));
      return list;
    },
    get activeFilters() {
      const a = [];
      if (this.f.mat !== "Any") a.push({ label: this.f.mat, clear: () => (this.f.mat = "Any") });
      if (this.f.price !== "any") a.push({ label: PRICE_BANDS.find((p) => p[0] === this.f.price)[1], clear: () => (this.f.price = "any") });
      return a;
    },
    pickRoom(room) { this.go(room === "All" ? "/chairs" : "/chairs?room=" + room); },
    clearFilters() { this.f.mat = "Any"; this.f.price = "any"; if (this.f.room !== "All") this.go("/chairs"); },

    // ---------- chair page
    get colour() { const c = this.chair; return c && c.colours.length ? c.colours[this.pv.colour] || c.colours[0] : null; },
    get stageBg() { const c = this.chair; if (!c) return "#EFE6D8"; return this.colour ? shades(this.colour.hex).bg : c.tint; },
    slides(c) {
      if (!c) return [];
      const s = [];
      const hex = this.colour ? this.colour.hex : "#7E9A86";
      const cname = this.colour ? this.colour.name : "";
      if (c.renders) {
        // Rendered pictures: img/chairs/<slug>/<colour>-<view>.webp
        const ci = Math.max(0, c.colours.indexOf(this.colour));
        [["hero", "Front"], ["side", "Side"], ["room", "In a room"]].forEach(([v, label]) => {
          const src = `img/chairs/${c.slug}/${ci}-${v}.webp`;
          const room = v === "room";
          s.push({ key: v, label, img: src, src, w: room ? 1100 : 900, h: room ? 880 : 900, room, alt: `${c.name}${cname ? " in " + cname : ""}, ${room ? "in a living room" : label.toLowerCase() + " view"}` });
        });
      } else if (c.art) {
        s.push({ key: "art", label: "Picture", img: c.art, src: c.art, w: 1200, h: 1200, alt: c.name });
      }
      c.photos.forEach((p, i) => s.push({ key: "p" + i, label: "Photo " + (i + 1), img: p.thumb, src: p.full, w: 0, h: 0, photo: true, alt: c.name + ", photo " + (i + 1) }));
      return s;
    },
    async zoom(i) {
      const c = this.chair;
      const list = this.slides(c);
      if (!list.length) return;
      const data = await Promise.all(list.map((s) => new Promise((resolve) => {
        if (s.w) return resolve({ src: s.src, width: s.w, height: s.h, alt: s.alt });
        const im = new Image();
        im.onload = () => resolve({ src: s.src, width: im.naturalWidth, height: im.naturalHeight, alt: c.name });
        im.onerror = () => resolve({ src: s.src, width: 1600, height: 1200, alt: c.name });
        im.src = s.src;
      })));
      const PS = await (window.kursiPhotoSwipe ||= import("../vendor/photoswipe.esm.min.js").then((m) => m.default).catch(() => null));
      if (!PS) return;
      const pswp = new PS({ dataSource: data, index: i, bgOpacity: 0.94, showHideAnimationType: "fade", wheelToZoom: true });
      pswp.init();
    },
    stepQty(d) {
      const c = this.chair; if (!c) return;
      const min = this.trade ? c.moq : 1;
      this.pv.qty = Math.min(9999, Math.max(min, (Number(this.pv.qty) || min) + d));
      this.pv.added = false;
    },
    get pvUnit() { const c = this.chair; if (!c) return 0; return this.trade ? this.tierPrice(c, this.pv.qty) : c.retail_price; },
    tierOn(c, i) {
      if (!this.trade) return false;
      const q = this.pv.qty, t = c.tiers[i], n = c.tiers[i + 1];
      return q >= t.min && (!n || q < n.min);
    },
    related(c) { return this.chairs.filter((x) => x.slug !== c.slug && x.room === c.room).concat(this.chairs.filter((x) => x.slug !== c.slug && x.room !== c.room)).slice(0, 3); },

    // ---------- enquiry list (retail)
    addToEnquiry() {
      const c = this.chair; if (!c) return;
      const colour = this.colour ? this.colour.name : "";
      const qty = Math.max(1, Number(this.pv.qty) || 1);
      const found = this.enquiry.find((l) => l.slug === c.slug && l.colour === colour);
      if (found) found.qty = Math.min(999, found.qty + qty);
      else this.enquiry.push({ slug: c.slug, colour, qty });
      this.pv.added = true;
      this.flash(`Added ${qty} ${c.name} to your enquiry list`);
    },
    get enquiryCount() { return this.enquiry.reduce((n, l) => n + l.qty, 0); },
    get enquiryLines() {
      return this.enquiry.map((l, i) => {
        const c = this.bySlug(l.slug);
        return c ? { ...l, i, c, each: c.retail_price, sum: c.retail_price * l.qty } : null;
      }).filter(Boolean);
    },
    get enquiryTotal() { return this.enquiryLines.reduce((n, l) => n + l.sum, 0); },
    enquiryQty(i, d) { const l = this.enquiry[i]; if (l) l.qty = Math.min(999, Math.max(1, l.qty + d)); },
    enquiryRemove(i) { this.enquiry.splice(i, 1); },

    async sendEnquiry() {
      const e = this.enq; e.errors = {}; e.sendError = "";
      if (!e.name.trim()) e.errors.name = "Please add your name.";
      if (!/^[0-9+ ()-]{8,20}$/.test(e.phone.trim())) e.errors.phone = "Please add a phone number we can call.";
      if (e.email.trim() && !/^\S+@\S+\.\S+$/.test(e.email.trim())) e.errors.email = "That email address doesn't look right.";
      if (!e.city.trim()) e.errors.city = "Please add your city.";
      if (!this.enquiryLines.length) e.sendError = "Your enquiry list is empty.";
      if (Object.keys(e.errors).length || e.sendError) return;
      e.sending = true;
      try {
        const rec = await fakeSend({
          name: e.name.trim(), phone: e.phone.trim(), email: e.email.trim(), city: e.city.trim(), notes: e.notes.trim(),
          items: this.enquiryLines.map((l) => ({ chair: l.c.name, slug: l.slug, colour: l.colour, qty: l.qty, each: l.each })),
          estimate: this.enquiryTotal,
        });
        this.lastRef = "KC-E-" + rec.id.slice(-6).toUpperCase();
        keep("lastRef", this.lastRef);
        this.enquiry = [];
        Object.assign(e, { name: "", phone: "", email: "", city: "", notes: "" });
        this.go("/enquiry/sent");
      } catch (err) {
        e.sendError = "We couldn't send that just now. Please check the details and try again.";
        (err.fields || []).forEach((k) => (e.errors[k] = "Please check this."));
      } finally {
        e.sending = false;
      }
    },

    // ---------- compare
    inCompare(slug) { return this.compare.includes(slug); },
    toggleCompare(slug) {
      if (this.inCompare(slug)) { this.compare = this.compare.filter((s) => s !== slug); return; }
      if (this.compare.length >= 3) { this.flash("You can compare up to 3 chairs. Remove one first."); return; }
      this.compare = this.compare.concat([slug]);
      this.flash("Added to compare");
    },
    get compared() { return this.compare.map((s) => this.bySlug(s)).filter(Boolean); },
    get compareRows() {
      const keys = [];
      this.compared.forEach((c) => Object.keys(c.dimensions).forEach((k) => { if (!keys.includes(k)) keys.push(k); }));
      return keys;
    },

    // ---------- wholesale quote
    addToQuote(c, qty) {
      const q = Math.max(c.moq, Number(qty) || c.moq);
      const found = this.quote.lines.find((l) => l.slug === c.slug);
      if (found) found.qty = Math.max(found.qty, q); else this.quote.lines.push({ slug: c.slug, qty: q });
      this.quote.step = 1;
      this.go("/quote");
    },
    get quoteLines() {
      return this.quote.lines.map((l, i) => {
        const c = this.bySlug(l.slug);
        if (!c) return null;
        const each = this.tierPrice(c, l.qty);
        return { ...l, i, c, each, sum: each * l.qty };
      }).filter(Boolean);
    },
    get quoteTotal() { return this.quoteLines.reduce((n, l) => n + l.sum, 0); },
    get quoteCount() { return this.quoteLines.reduce((n, l) => n + l.qty, 0); },
    get quoteAddable() { return this.chairs.filter((c) => !this.quote.lines.some((l) => l.slug === c.slug)); },
    quoteAdd(c) { this.quote.lines.push({ slug: c.slug, qty: c.moq }); },
    quoteQty(i, d) {
      const l = this.quote.lines[i]; const c = l && this.bySlug(l.slug); if (!c) return;
      l.qty = Math.min(9999, Math.max(c.moq, l.qty + d));
    },
    quoteSetQty(i, v) {
      const l = this.quote.lines[i]; const c = l && this.bySlug(l.slug); if (!c) return;
      l.qty = Math.min(9999, Math.max(c.moq, parseInt(v, 10) || c.moq));
    },
    quoteRemove(i) { this.quote.lines.splice(i, 1); },
    quoteValid(step) {
      const q = this.quote; const er = {};
      if (step === 1 && !q.lines.length) er.lines = "Add at least one chair to your quote.";
      if (step === 2) {
        if (!q.business.trim()) er.business = "Please add your business name.";
        if (!q.contact_name.trim()) er.contact_name = "Please add your name.";
        if (!/^[0-9+ ()-]{8,20}$/.test(q.phone.trim())) er.phone = "Please add a phone number we can call.";
        if (q.email.trim() && !/^\S+@\S+\.\S+$/.test(q.email.trim())) er.email = "That email address doesn't look right.";
        if (q.gstin.trim() && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/.test(q.gstin.trim().toUpperCase())) er.gstin = "A GSTIN has 15 characters, like 36ABCDE1234F1Z5.";
      }
      if (step === 3 && !q.city.trim()) er.city = "Please add the delivery city.";
      q.errors = er;
      return !Object.keys(er).length;
    },
    quoteNext() {
      if (!this.quoteValid(this.quote.step)) return;
      if (this.quote.step < 3) { this.quote.step++; this.scrollToQuote(); } else this.sendQuote();
    },
    quoteBack() { if (this.quote.step > 1) { this.quote.step--; this.quote.errors = {}; this.scrollToQuote(); } },
    scrollToQuote() { this.$nextTick(() => { const el = document.getElementById("quote-top"); if (el) el.scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth", block: "start" }); }); },
    async sendQuote() {
      const q = this.quote; q.sendError = ""; q.sending = true;
      try {
        const rec = await fakeSend({
          business: q.business.trim(), contact_name: q.contact_name.trim(), phone: q.phone.trim(), email: q.email.trim(),
          gstin: q.gstin.trim().toUpperCase(), project_type: q.project_type, city: q.city.trim(),
          needed_by: q.needed_by ? q.needed_by + " 00:00:00.000Z" : "", own_fabric: !!q.own_fabric, notes: q.notes.trim(),
          items: this.quoteLines.map((l) => ({ chair: l.c.name, slug: l.slug, qty: l.qty, each: l.each })),
          estimate: this.quoteTotal,
        });
        this.lastRef = "KC-Q-" + rec.id.slice(-6).toUpperCase();
        keep("lastRef", this.lastRef);
        Object.assign(q, { lines: [], step: 1, notes: "", needed_by: "", own_fabric: false, errors: {} });
        this.go("/quote/sent");
      } catch (err) {
        q.sendError = "We couldn't send your request just now. Please check the details and try again.";
        if ((err.fields || []).some((k) => ["business", "contact_name", "phone", "email", "gstin"].includes(k))) q.step = 2;
        (err.fields || []).forEach((k) => (q.errors[k] = "Please check this."));
      } finally {
        q.sending = false;
      }
    },

    // ---------- contact
    async sendContact() {
      const m = this.contact; m.errors = {}; m.sendError = "";
      if (!m.name.trim()) m.errors.name = "Please add your name.";
      if (m.contact.trim().length < 6) m.errors.contact = "Please add a phone number or email.";
      if (m.message.trim().length < 5) m.errors.message = "Please write a short message.";
      if (Object.keys(m.errors).length) return;
      m.sending = true;
      try {
        await fakeSend({ name: m.name.trim(), contact: m.contact.trim(), topic: m.topic, message: m.message.trim() });
        Object.assign(m, { name: "", contact: "", message: "", sent: true });
      } catch {
        m.sendError = "We couldn't send that just now. Please try again.";
      } finally {
        m.sending = false;
      }
    },

    // ---------- misc
    flash(msg) {
      this.toast = msg;
      clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => (this.toast = ""), 2600);
    },
    get year() { return new Date().getFullYear(); },
  });
})();
