/* Fixed in-content AdSense units for aspirantdaily.com.
 *
 * Auto ads are switched off in AdSense; this file decides where ads go so they
 * never crowd the content:
 *   - never above the first section of a page (no ad under the title)
 *   - only at a gap before a new section, heading or MCQ card; never inside
 *     worked examples, tables, lists, answer options or card grids
 *   - at least MIN_GAP pixels of content between two in-content ads, and one
 *     ad per PX_PER_AD of content, up to MAX_ADS
 *   - nothing on interactive quiz pages or very short pages
 * Two placements follow the Teachings.ai layout:
 *   - hub and listing pages (index pages) get an in-feed unit right after
 *     their first card grid or link list
 *   - pages with enough content get one end-of-content unit, after the
 *     related links and before the previous/next navigation and footer
 * Every unit is labelled "Advertisement". To change density, edit the numbers
 * below; to use different ad units, change the SLOT values.
 */
(function () {
  "use strict";
  var CLIENT = "ca-pub-7495143337429327";
  var SLOT = "3676277973";       // responsive display unit
  var INFEED_SLOT = "5805932111";             // in-feed (fluid) unit, as on Teachings.ai
  var INFEED_LAYOUT = "-fb+5w+4e-db+86";
  var MAX_ADS = 6;               // display units between sections (in-feed and end units are extra)
  var PX_PER_AD = 2000;          // one ad per this much content height
  var MIN_BEFORE_FIRST = 600;    // px of content before the first ad
  var MIN_GAP = 1500;            // px of content between ads
  var MIN_AFTER_LAST = 500;      // px of content after the last in-content ad
  var MIN_FOR_END = 1200;        // content height needed for the end unit
  var MIN_GAP_END = 800;         // px between the last in-content ad and the end unit
  var NO_AD_PATHS = /^\/(quiz|quiz-selector|result|admin|404)(\.html)?$/;
  var HUB_PATHS = /(^|\/)(index(\.html)?)?$/;
  var BREAK_TAGS = /^(SECTION|ARTICLE|H2|H3)$/;
  var BREAK_CLASSES = /(^|\s)(mcq-card|mcq-item|content-box)(\s|$)/;
  // Never place an ad inside these.
  var NO_DESCEND = "table,ul,ol,dl,form,nav,details,pre,figure," +
    ".case-study,.highlight-box,.mcq-card,.mcq-item,.mcq-options,.options,.faq-item";
  // Blocks that end a page's content: the end unit goes before the first of these.
  var END_MARKERS = ".page-navigation,.page-nav,.prev-next";

  if (location.hostname !== "www.aspirantdaily.com") return;
  if (NO_AD_PATHS.test(location.pathname)) return;

  function addStyle() {
    var s = document.createElement("style");
    s.textContent =
      ".ad-slot{margin:40px auto;max-width:100%;text-align:center;clear:both}" +
      ".ad-slot .ad-label{display:block;font-size:11px;letter-spacing:.06em;text-transform:uppercase;" +
      "color:#8a8f98;margin-bottom:6px}" +
      ".ad-slot ins{display:block;min-height:100px}" +
      ".ad-slot.ad-infeed ins{text-align:left}";
    document.head.appendChild(s);
  }

  function makeSlot(kind) {
    var wrap = document.createElement("div");
    wrap.className = "ad-slot ad-" + kind;
    wrap.setAttribute("role", "complementary");
    wrap.setAttribute("aria-label", "Advertisement");
    var label = document.createElement("span");
    label.className = "ad-label";
    label.textContent = "Advertisement";
    var ins = document.createElement("ins");
    ins.className = "adsbygoogle";
    ins.setAttribute("data-ad-client", CLIENT);
    if (kind === "infeed") {
      ins.setAttribute("data-ad-slot", INFEED_SLOT);
      ins.setAttribute("data-ad-format", "fluid");
      ins.setAttribute("data-ad-layout-key", INFEED_LAYOUT);
    } else {
      ins.setAttribute("data-ad-slot", SLOT);
      ins.setAttribute("data-ad-format", "auto");
      ins.setAttribute("data-full-width-responsive", "true");
    }
    wrap.appendChild(label);
    wrap.appendChild(ins);
    return wrap;
  }

  // The element whose children are the page's blocks: <main>, or the single
  // wrapper inside it when <main> only holds one child.
  function contentRoot() {
    var root = document.querySelector("main");
    for (var depth = 0; root && root.children.length === 1 && depth < 3; depth++) {
      root = root.children[0];
    }
    return root;
  }

  // Grids and row flex containers lay children side by side; an ad there
  // would become a card, so never insert into them.
  function stacksVertically(el) {
    var cs = window.getComputedStyle(el);
    if (cs.display.indexOf("grid") !== -1) return false;
    if (cs.display.indexOf("flex") !== -1 && cs.flexDirection.indexOf("column") === -1) return false;
    return true;
  }

  function isBreak(el) {
    return BREAK_TAGS.test(el.tagName) || BREAK_CLASSES.test(el.className || "");
  }

  // A card grid or link list: the "feed" an in-feed unit follows.
  function isFeed(el) {
    if (/^(UL|OL)$/.test(el.tagName)) return true;
    if (!stacksVertically(el)) return true;
    return !!el.querySelector(":scope > ul, :scope > ol") ||
      Array.prototype.some.call(el.children, function (c) { return !stacksVertically(c); });
  }

  // Elements an ad may be inserted before, in document order. Tall blocks
  // are searched one or two levels down so long pages get spaced ads too.
  function candidates(parent, depth, out) {
    if (!stacksVertically(parent)) return out;
    var kids = parent.children;
    for (var i = 0; i < kids.length; i++) {
      var el = kids[i];
      if (!el.offsetHeight) continue;
      if (i > 0 && isBreak(el)) out.push(el);
      if (depth < 2 && el.offsetHeight > MIN_GAP && !el.matches(NO_DESCEND)) {
        candidates(el, depth + 1, out);
      }
    }
    return out;
  }

  // Hub pages: the visible block right after the first feed that ends at
  // least MIN_BEFORE_FIRST into the content.
  function infeedSpot(root, yOf) {
    var kids = root.children;
    for (var i = 0; i < kids.length - 1; i++) {
      if (!kids[i].offsetHeight || !isFeed(kids[i])) continue;
      for (var j = i + 1; j < kids.length; j++) {
        if (!kids[j].offsetHeight) continue;
        if (yOf(kids[j]) >= MIN_BEFORE_FIRST) return kids[j];
        break;
      }
    }
    return null;
  }

  // Where the end unit goes: before the page navigation inside the content,
  // or after the last block. Returns {parent, before, y}.
  function endSpot(root, yOf, height) {
    var nav = root.querySelector(END_MARKERS);
    if (nav && nav.offsetHeight && stacksVertically(nav.parentNode)) {
      return { parent: nav.parentNode, before: nav, y: yOf(nav) };
    }
    return { parent: root, before: null, y: height };
  }

  function place() {
    var root = contentRoot();
    if (!root || document.querySelector(".ad-slot")) return;
    var top = root.getBoundingClientRect().top + window.pageYOffset;
    var height = root.offsetHeight;
    var yOf = function (el) { return el.getBoundingClientRect().top + window.pageYOffset - top; };
    var limit = Math.min(MAX_ADS, Math.round(height / PX_PER_AD));
    // Spread the ads over the whole page rather than bunching them at the top.
    var gap = Math.max(MIN_GAP, height / (limit + 1));

    // Measure everything first, then insert, so earlier ads do not shift
    // the measurements.
    var chosen = [];   // {el, y, kind}
    var hub = HUB_PATHS.test(location.pathname);
    var feedEl = hub ? infeedSpot(root, yOf) : null;
    if (feedEl && height - yOf(feedEl) >= MIN_AFTER_LAST) {
      chosen.push({ el: feedEl, y: yOf(feedEl), kind: "infeed" });
    }

    var spots = candidates(root, 0, []).map(function (el) {
      return { el: el, y: yOf(el) };
    }).sort(function (a, b) { return a.y - b.y; });

    var inContent = 0;   // the in-feed unit is extra, like the end unit
    for (var i = 0; i < spots.length && inContent < limit; i++) {
      var y = spots[i].y;
      if (y < MIN_BEFORE_FIRST) continue;
      if (height - y < MIN_AFTER_LAST) break;
      var clear = chosen.every(function (c) { return Math.abs(c.y - y) >= gap; });
      if (!clear) continue;
      chosen.push({ el: spots[i].el, y: y, kind: "display" });
      inContent++;
    }

    var end = null;
    if (height >= MIN_FOR_END) {
      var e = endSpot(root, yOf, height);
      var clearEnd = e.y >= MIN_BEFORE_FIRST && chosen.every(function (c) {
        return e.y - c.y >= MIN_GAP_END;
      });
      if (clearEnd) end = e;
    }
    if (!chosen.length && !end) return;

    addStyle();
    chosen.forEach(function (c) {
      c.el.parentNode.insertBefore(makeSlot(c.kind), c.el);
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    });
    if (end) {
      end.parent.insertBefore(makeSlot("end"), end.before);
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", place);
  } else {
    place();
  }
})();
