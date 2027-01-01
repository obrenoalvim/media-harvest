(function () {
  "use strict";

  // ===== State =====
  var mediaItems = [];
  var itemsByUrl = Object.create(null); // dedupe: one card per URL
  var cardsById = Object.create(null); // item.id -> { card, size } for cards in the grid
  var clearedByUrl = Object.create(null); // cleared items seen on this page, kept so they can be shown again
  var dismissedHashes = new Set(); // hashes cleared by the user — never re-add these
  var DISMISSED_STORAGE_KEY = "mediaharvest_dismissed";
  var DISMISSED_MAX = 5000; // ponytail: FIFO cap so this can't grow forever across a long session
  var ZIP_FETCH_LIMIT = 6;
  var typeFilter = "all";
  var textFilter = "";
  var minSize = 0;
  var autoDownload = false;
  var isListening = false;
  var resyncTimer = null;
  var renderPending = false;
  var previewOpener = null;
  var selectedIds = new Set();
  var lastSelectedId = null;
  var zipBusy = false;

  // ===== DOM refs =====
  var grid = document.getElementById("media-grid");
  var emptyState = document.getElementById("empty-state");
  var emptyHidden = document.getElementById("empty-hidden");
  var btnShowCleared = document.getElementById("btn-show-cleared");
  var tabs = document.querySelectorAll(".tab");
  var filterInput = document.getElementById("filter-input");
  var imgCount = document.getElementById("img-count");
  var vidCount = document.getElementById("vid-count");
  var totalSize = document.getElementById("total-size");
  var btnClear = document.getElementById("btn-clear");
  var btnDownloadAll = document.getElementById("btn-download-all");
  var btnDownloadAllLabel = document.getElementById("download-all-label");
  var btnClearSelection = document.getElementById("btn-clear-selection");
  var minSizeSelect = document.getElementById("min-size-select");
  var autoDownloadToggle = document.getElementById("auto-download-toggle");
  var statusBadge = document.getElementById("status-badge");
  var previewModal = document.getElementById("preview-modal");
  var modalTitle = document.getElementById("modal-title");
  var modalBody = document.getElementById("modal-body");
  var modalUrl = document.getElementById("modal-url");
  var modalDownload = document.getElementById("modal-download");
  var modalClose = document.getElementById("modal-close");
  var currentPreviewItem = null;
  var toastEl = document.getElementById("toast");
  var toastTimer = null;

  // ===== Constants =====
  var IMAGE_EXTS = ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "ico", "avif", "apng"];
  var VIDEO_EXTS = ["mp4", "webm", "ogg", "ogv", "mov", "m4v", "mkv", "avi", "m3u8", "ts"];

  // Mirrors background.js's EXT_BY_MIME — used to give zip entries a real
  // extension when the source url had none (extensionless CDN paths,
  // signed URLs, data: URIs), same as the single-file download path already does.
  var EXT_BY_MIME = {
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/gif": ".gif",
    "image/webp": ".webp",
    "image/svg+xml": ".svg",
    "image/bmp": ".bmp",
    "image/x-icon": ".ico",
    "image/avif": ".avif",
    "image/apng": ".apng",
    "video/mp4": ".mp4",
    "video/webm": ".webm",
    "video/ogg": ".ogv",
    "video/quicktime": ".mov",
    "video/x-msvideo": ".avi",
    "video/x-matroska": ".mkv"
  };

  var MEDIA_EXT = /\.(png|jpe?g|jfif|gif|webp|svg|bmp|ico|avif|apng|mp4|webm|og[gv]|mov|m4v|mkv|avi|m3u8|ts)$/i;

  // ===== Utilities =====
  function getExtension(url) {
    try {
      var u = new URL(url);
      var path = u.pathname;
      var dot = path.lastIndexOf(".");
      if (dot < 0) return "";
      return path.substring(dot + 1).toLowerCase().split("?")[0];
    } catch (e) {
      return "";
    }
  }

  function getFileName(url) {
    if (url.indexOf("data:") === 0) return "inline_image_" + (mediaItems.length + 1);
    try {
      var u = new URL(url);
      var name = u.pathname.split("/").pop();
      if (!name) name = "media_" + Date.now();
      return decodeURIComponent(name);
    } catch (e) {
      return "media_" + Date.now();
    }
  }

  function getDomain(url) {
    if (url.indexOf("data:") === 0) return "inline (data URI)";
    try {
      return new URL(url).hostname;
    } catch (e) {
      return "";
    }
  }

  // Chrome-specific extension field on HAR entries — a reliable fallback
  // when the response has no usable mime type or file extension (e.g.
  // an API endpoint serving an image from an extensionless URL).
  function getResourceType(request) {
    try {
      return (request._resourceType || "").toLowerCase();
    } catch (e) {
      return "";
    }
  }

  function dataUriMime(url) {
    var m = /^data:([^;,]+)?/.exec(url);
    return (m && m[1]) || "";
  }

  // Short, fixed-size id for a url — used for the dismissed-list so a
  // handful of huge base64 data: URIs don't blow past chrome.storage's quota.
  function hashUrl(url) {
    var h = 0x811c9dc5;
    for (var i = 0; i < url.length; i++) {
      h ^= url.charCodeAt(i);
      h = (h * 0x01000193) >>> 0;
    }
    return h.toString(36);
  }

  function persistDismissed() {
    try {
      if (!chrome.storage || !chrome.storage.local) return;
      var list = Array.from(dismissedHashes).slice(-DISMISSED_MAX);
      var toStore = {};
      toStore[DISMISSED_STORAGE_KEY] = list;
      chrome.storage.local.set(toStore);
    } catch (e) {}
  }

  function estimateDataUriSize(url) {
    var comma = url.indexOf(",");
    return comma >= 0 ? Math.floor((url.length - comma - 1) * 0.75) : 0;
  }

  function formatSize(bytes) {
    if (!bytes || bytes === 0) return "0 B";
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1048576) return (bytes / 1024).toFixed(1) + " KB";
    if (bytes < 1073741824) return (bytes / 1048576).toFixed(1) + " MB";
    return (bytes / 1073741824).toFixed(2) + " GB";
  }

  function classifyMedia(url, mime, resourceType) {
    var ext = getExtension(url);
    if (mime && mime.indexOf("image/") === 0) return "image";
    if (mime && mime.indexOf("video/") === 0) return "video";
    // main.ts from a dev server and wiki pages like /File:Photo.jpg only look like media
    if (/javascript|typescript|html/i.test(mime)) return null;
    if (IMAGE_EXTS.indexOf(ext) >= 0) return "image";
    if (VIDEO_EXTS.indexOf(ext) >= 0) return "video";
    if (resourceType === "image") return "image";
    if (resourceType === "media") return "video";
    return null;
  }

  function showToast(message, kind) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.className = "toast" + (kind ? " " + kind : "");
    toastEl.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.hidden = true; }, 4000);
  }

  // ===== Capture (shared by network requests and inline data-URI images) =====
  function registerItem(url, mime, size, resourceType) {
    if (!url) return;

    // One card per URL. A later sighting of the same URL (e.g. picked up
    // again by both the live listener and a HAR resync) just tops up the
    // size/mime instead of piling up duplicate cards.
    var existing = itemsByUrl[url];
    if (existing) {
      if (mime && !existing.mime) existing.mime = mime;
      if (size && !existing.size) {
        existing.size = size;
        var entry = cardsById[existing.id];
        if (entry) entry.size.textContent = formatSize(size);
        updateCounts();
        scheduleRender();
      }
      return;
    }

    var type = classifyMedia(url, mime, resourceType);
    if (!type) return;
    if (clearedByUrl[url]) return; // user cleared this one this session — stay gone

    var item = {
      id: url + "_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
      url: url,
      hash: hashUrl(url),
      type: type,
      mime: mime,
      size: size,
      domain: getDomain(url),
      name: getFileName(url),
      timestamp: Date.now()
    };

    if (dismissedHashes.has(item.hash)) { // cleared in an earlier session
      clearedByUrl[url] = item;
      scheduleRender();
      return;
    }

    itemsByUrl[url] = item;
    mediaItems.push(item);
    updateCounts();
    scheduleRender();

    if (autoDownload) {
      downloadMedia(item);
    }
  }

  // ===== Network interception =====
  function onRequestFinished(request) {
    var url = null;
    try {
      url = request.request.url;
    } catch (e) {
      return;
    }

    // blob: object URLs only resolve inside the page's own JS realm — the
    // extension can't fetch their bytes, so they're out of scope.
    // data: URIs (inline base64 images) ARE kept: Chrome's Network domain
    // does emit a request-finished-style entry for <img src="data:...">
    // loads, and skipping them here was dropping every one of those images.
    if (!url || url.indexOf("blob:") === 0) return;

    var status = request.response && request.response.status;
    if (!hasMediaBody(url, status)) return;

    var mime = "";
    var size = 0;
    try {
      if (request.response && request.response.content) {
        mime = request.response.content.mimeType || "";
        size = request.response.content.size || 0;
      }
    } catch (e) {
      // some requests may not have response content yet
    }

    // Also check the response headers for content-type if mime is empty
    if (!mime) {
      try {
        if (request.response && request.response.headers) {
          for (var h = 0; h < request.response.headers.length; h++) {
            if (request.response.headers[h].name.toLowerCase() === "content-type") {
              mime = request.response.headers[h].value;
              break;
            }
          }
        }
      } catch (e) {}
    }

    var total = contentRangeTotal(request.response && request.response.headers);
    if (total) size = total;

    // data: entries often carry no response/content metadata at all — the
    // mime type is right there in the URL prefix, so read it from there.
    if (!mime && url.indexOf("data:") === 0) {
      mime = dataUriMime(url);
      if (!size) size = estimateDataUriSize(url);
    }

    registerItem(url, mime, size, getResourceType(request));
  }

  // Re-pull the DevTools Network panel's HAR log and merge it in. This is
  // the safety net for requests the live onRequestFinished listener drops —
  // a known Chrome quirk (worse on hard reloads) — and for anything that
  // finished while this panel's page hadn't been opened/focused yet, so
  // capture keeps working across reloads and SPA navigations instead of
  // only ever seeing the first batch.
  function resyncFromHAR() {
    try {
      chrome.devtools.network.getHAR(function (harLog) {
        if (harLog && harLog.entries) {
          for (var i = 0; i < harLog.entries.length; i++) {
            onRequestFinished(harLog.entries[i]);
          }
        }
      });
    } catch (e) {}
  }

  function attachNetworkListener() {
    try {
      if (chrome.devtools && chrome.devtools.network) {
        // Listen for requests going forward.
        chrome.devtools.network.onRequestFinished.addListener(onRequestFinished);

        // DevTools only loads this panel's page the first time the user
        // clicks its tab, so requests that already finished (e.g. all the
        // images a page loaded before MediaHarvest was opened) never reach
        // onRequestFinished. Backfill them immediately, then keep
        // resyncing periodically as a safety net (see resyncFromHAR).
        resyncFromHAR();
        resyncTimer = setInterval(resyncFromHAR, 2500);

        isListening = true;
        statusBadge.textContent = "Listening";
        statusBadge.classList.remove("paused");
      } else {
        statusBadge.textContent = "No Network API";
        statusBadge.classList.add("paused");
      }
    } catch (e) {
      statusBadge.textContent = "Error";
      statusBadge.classList.add("paused");
    }
  }

  // ===== Inline data-URI images (never hit the network, so the listener
  // above can never see them — reported by content.js instead) =====
  function attachDataUriListener() {
    if (!chrome.runtime || !chrome.runtime.onMessage) return;
    chrome.runtime.onMessage.addListener(function (message, sender) {
      if (!message || message.action !== "dataImage") return;
      if (!sender.tab || sender.tab.id !== chrome.devtools.inspectedWindow.tabId) return;
      registerItem(message.url, message.mime, message.size, "image");
    });
  }

  // ===== Rendering =====
  function getFilteredItems() {
    return mediaItems.filter(function (item) {
      if (typeFilter !== "all" && item.type !== typeFilter) return false;
      if (minSize > 0 && item.size < minSize) return false;
      if (textFilter) {
        var q = textFilter.toLowerCase();
        if (item.url.toLowerCase().indexOf(q) < 0 &&
            item.domain.toLowerCase().indexOf(q) < 0 &&
            item.name.toLowerCase().indexOf(q) < 0) return false;
      }
      return true;
    });
  }

  function updateCounts() {
    var imgs = 0, vids = 0, total = 0;
    for (var i = 0; i < mediaItems.length; i++) {
      if (mediaItems[i].type === "image") imgs++;
      else vids++;
      total += mediaItems[i].size || 0;
    }
    imgCount.textContent = imgs;
    vidCount.textContent = vids;
    totalSize.textContent = formatSize(total);
  }

  function createCard(item) {
    var card = document.createElement("div");
    card.className = "media-card";
    card.setAttribute("data-id", item.id);

    // Thumbnail
    var thumb = document.createElement("div");
    thumb.className = "media-thumb";

    var badge = document.createElement("span");
    badge.className = "media-type-badge " + item.type;
    badge.textContent = item.type;
    thumb.appendChild(badge);

    if (item.type === "image") {
      var img = document.createElement("img");
      img.loading = "lazy";
      img.src = item.url;
      img.alt = item.name;
      // Handle load errors without inline handlers (Brave CSP-safe)
      img.addEventListener("error", function () {
        img.style.display = "none";
        if (placeholder) placeholder.style.display = "flex";
      });
      thumb.appendChild(img);

      var placeholder = document.createElement("div");
      placeholder.className = "placeholder";
      placeholder.style.display = "none";
      placeholder.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>';
      thumb.appendChild(placeholder);
    } else {
      var ph = document.createElement("div");
      ph.className = "placeholder";
      ph.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>';
      thumb.appendChild(ph);
    }

    var check = document.createElement("input");
    check.type = "checkbox";
    check.className = "select-box";
    check.setAttribute("aria-label", "Select " + item.name);
    check.addEventListener("click", function (e) {
      e.stopPropagation();
      onSelectClick(item, check.checked, e.shiftKey);
    });
    thumb.appendChild(check);

    card.appendChild(thumb);

    // Info
    var info = document.createElement("div");
    info.className = "media-info";

    var nameDiv = document.createElement("div");
    nameDiv.className = "media-name";
    nameDiv.setAttribute("title", item.name);
    nameDiv.textContent = item.name;
    info.appendChild(nameDiv);

    var meta = document.createElement("div");
    meta.className = "media-meta";
    meta.innerHTML =
      '<span></span><span class="dot"></span><span></span>';
    meta.children[0].textContent = item.domain;
    var sizeEl = meta.children[2];
    sizeEl.textContent = formatSize(item.size);
    info.appendChild(meta);

    card.appendChild(info);

    // Actions (hover overlay)
    var actions = document.createElement("div");
    actions.className = "media-actions";

    var btnPreview = document.createElement("button");
    btnPreview.className = "action-btn btn-preview";
    btnPreview.setAttribute("title", "Preview " + item.name);
    btnPreview.setAttribute("aria-label", "Preview " + item.name);
    btnPreview.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
    actions.appendChild(btnPreview);

    var btnDownload = document.createElement("button");
    btnDownload.className = "action-btn btn-download";
    btnDownload.setAttribute("title", "Download " + item.name);
    btnDownload.setAttribute("aria-label", "Download " + item.name);
    btnDownload.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>';
    actions.appendChild(btnDownload);

    card.appendChild(actions);

    // Card click — all events via addEventListener, no inline handlers
    card.addEventListener("click", function (e) {
      if (e.target.closest(".btn-download")) {
        e.stopPropagation();
        downloadMedia(item);
      } else if (e.target.closest(".btn-preview")) {
        e.stopPropagation();
        openPreview(item);
      } else {
        openPreview(item);
      }
    });

    return { card: card, size: sizeEl, check: check };
  }

  function selectedVisibleItems() {
    return getFilteredItems().filter(function (item) { return selectedIds.has(item.id); });
  }

  function onSelectClick(item, on, shift) {
    var ids = shift
      ? selectRange(getFilteredItems().map(function (i) { return i.id; }), lastSelectedId, item.id)
      : [item.id];
    for (var i = 0; i < ids.length; i++) {
      if (on) selectedIds.add(ids[i]);
      else selectedIds.delete(ids[i]);
    }
    lastSelectedId = item.id;
    paintSelection();
  }

  function paintSelection() {
    for (var id in cardsById) {
      var on = selectedIds.has(id);
      cardsById[id].check.checked = on;
      cardsById[id].card.classList.toggle("selected", on);
    }
    btnClearSelection.hidden = selectedIds.size === 0;
    if (zipBusy) return;
    var picked = selectedVisibleItems().length;
    btnDownloadAllLabel.textContent = picked ? "Download selected (" + picked + ")" : "Download All";
  }

  // A page load registers hundreds of items in a row; draw them once per frame.
  function scheduleRender() {
    if (renderPending) return;
    renderPending = true;
    requestAnimationFrame(function () {
      renderPending = false;
      renderGrid();
    });
  }

  function renderGrid() {
    var items = getFilteredItems();

    var wanted = Object.create(null);
    for (var i = 0; i < items.length; i++) wanted[items[i].id] = true;
    for (var id in cardsById) {
      if (!wanted[id]) {
        cardsById[id].card.remove();
        delete cardsById[id];
      }
    }

    var cleared = Object.keys(clearedByUrl).length;
    btnShowCleared.hidden = cleared === 0;
    btnShowCleared.textContent = "Show cleared (" + cleared + ")";

    emptyState.style.display = items.length === 0 ? "flex" : "none";
    emptyHidden.hidden = items.length !== 0 || cleared === 0;
    emptyHidden.textContent = cleared + (cleared === 1 ? " file" : " files") + " hidden because you cleared " + (cleared === 1 ? "it." : "them.");

    var prev = null;
    for (i = 0; i < items.length; i++) {
      var entry = cardsById[items[i].id] || (cardsById[items[i].id] = createCard(items[i]));
      var want = prev ? prev.card.nextSibling : grid.firstChild;
      if (entry.card !== want) grid.insertBefore(entry.card, want);
      prev = entry;
    }
    paintSelection();
  }

  // ===== Preview Modal =====
  function openPreview(item) {
    previewOpener = document.activeElement;
    currentPreviewItem = item;
    modalTitle.textContent = item.name;
    modalUrl.textContent = item.url;

    // Clear previous content
    while (modalBody.firstChild) {
      modalBody.removeChild(modalBody.firstChild);
    }

    if (item.type === "image") {
      var img = document.createElement("img");
      img.src = item.url;
      img.alt = item.name;
      modalBody.appendChild(img);
    } else {
      var video = document.createElement("video");
      video.src = item.url;
      video.controls = true;
      video.autoplay = true;
      modalBody.appendChild(video);
    }

    previewModal.classList.add("active");
    modalClose.focus();
  }

  function closePreview() {
    previewModal.classList.remove("active");
    // Stop video playback
    var videos = modalBody.querySelectorAll("video");
    for (var i = 0; i < videos.length; i++) {
      videos[i].pause();
      videos[i].src = "";
    }
    while (modalBody.firstChild) {
      modalBody.removeChild(modalBody.firstChild);
    }
    currentPreviewItem = null;
    if (previewOpener && previewOpener.focus) previewOpener.focus();
    previewOpener = null;
  }

  // ===== Download =====
  function downloadMedia(item) {
    var filename = item.name || "media_" + Date.now();
    try {
      chrome.runtime.sendMessage(
        {
          action: "download",
          url: item.url,
          filename: filename,
          mime: item.mime || ""
        },
        function (response) {
          // This was the silent-failure bug: chrome.runtime.lastError only
          // covers messaging itself. The background's own download failure
          // (response.success === false, e.g. the URL 404'd, got blocked,
          // or the filename was rejected) was never checked, so a failed
          // download just did nothing with zero feedback.
          if (chrome.runtime.lastError) {
            console.error("[MediaHarvest] sendMessage error:", chrome.runtime.lastError.message);
            showToast("Download failed: " + chrome.runtime.lastError.message, "error");
            return;
          }
          if (!response || response.success === false) {
            var reason = (response && response.error) || "unknown error";
            console.error("[MediaHarvest] Download failed for", item.url, "-", reason);
            showToast('Download failed for "' + item.name + '": ' + reason, "error");
          }
        }
      );
    } catch (e) {
      console.error("[MediaHarvest] Download failed:", e);
      showToast("Download failed: " + e.message, "error");
    }
  }

  function downloadIndividually(items) {
    for (var i = 0; i < items.length; i++) {
      (function (item, delay) {
        setTimeout(function () {
          downloadMedia(item);
        }, delay);
      })(items[i], i * 200);
    }
  }

  function ensureExtension(name, mime) {
    name = name || "media_" + Date.now();
    if (MEDIA_EXT.test(name)) return name;

    var cleanMime = (mime || "").split(";")[0].trim().toLowerCase();
    var ext = EXT_BY_MIME[cleanMime];
    if (!ext) ext = cleanMime.indexOf("video/") === 0 ? ".mp4" : cleanMime.indexOf("image/") === 0 ? ".jpg" : name.indexOf(".") > 0 ? "" : ".bin";
    return name + ext;
  }

  // One file per click means one confirmation dialog / disk write per item —
  // painful once there are more than a handful. Bundle everything into a
  // single zip instead, so "Download All" is really one download.
  //
  // Every stage reports visible progress on the button itself: with no
  // feedback, a batch that's genuinely just slow (lots of large images) is
  // indistinguishable from one that's silently broken.
  function downloadBatch() {
    var picked = selectedVisibleItems();
    var items = picked.length ? picked : getFilteredItems();
    if (!items.length) return;

    if (typeof JSZip === "undefined") {
      showToast("Zip library didn't load, downloading files individually instead.", "error");
      downloadIndividually(items);
      return;
    }

    zipBusy = true;
    btnDownloadAll.disabled = true;

    var zip = new JSZip();
    var fetched = 0;
    var failed = 0;
    var total = items.length;

    function updateFetchProgress() {
      btnDownloadAllLabel.textContent = "Fetching " + fetched + "/" + total + (failed ? " (" + failed + " failed)" : "") + "...";
    }
    updateFetchProgress();

    runLimited(
      items,
      ZIP_FETCH_LIMIT,
      function (item) {
        return fetch(item.url, { credentials: "include" }).then(function (res) {
          if (!res.ok) throw new Error("HTTP " + res.status);
          // the real response header beats our possibly-stale captured mime
          var mime = (res.headers && res.headers.get("content-type")) || item.mime || "";
          return res.blob().then(function (blob) { return { blob: blob, mime: mime }; });
        });
      },
      function (index, result) {
        fetched++;
        if (!result.ok) {
          failed++;
          console.error("[MediaHarvest] zip: failed to fetch", items[index].url, result.error);
        }
        updateFetchProgress();
      }
    )
      .then(function (results) {
        var usable = [];
        for (var i = 0; i < results.length; i++) {
          if (results[i].ok) usable.push(i);
        }
        if (usable.length === 0) {
          // nothing usable came back — zipping an empty archive would just
          // look like another silent failure, so stop here and say so.
          throw new Error("could not fetch any of the " + total + " file(s), they may have expired or be blocked");
        }
        var names = uniqueNames(usable.map(function (i) {
          return ensureExtension(items[i].name, results[i].value.mime || items[i].mime);
        }));
        for (var k = 0; k < usable.length; k++) {
          zip.file(names[k], results[usable[k]].value.blob);
        }
        return zip.generateAsync({ type: "blob" }, function (metadata) {
          btnDownloadAllLabel.textContent = "Compressing " + Math.round(metadata.percent) + "%...";
        });
      })
      .then(function (zipBlob) {
        btnDownloadAllLabel.textContent = "Starting download...";
        var zipUrl = URL.createObjectURL(zipBlob);
        chrome.downloads.download(
          {
            url: zipUrl,
            filename: "mediaharvest_" + Date.now() + ".zip",
            saveAs: false,
            conflictAction: "uniquify"
          },
          function (downloadId) {
            // give the download a moment to pick up the blob before releasing it
            setTimeout(function () { URL.revokeObjectURL(zipUrl); }, 60000);
            if (chrome.runtime.lastError || !downloadId) {
              showToast("Zip download failed: " + (chrome.runtime.lastError ? chrome.runtime.lastError.message : "unknown error"), "error");
              return;
            }
            var msg = "Downloaded " + (fetched - failed) + " file(s) as one zip.";
            if (failed) msg += " " + failed + " failed to fetch.";
            showToast(msg, failed ? "error" : "success");
          }
        );
      })
      .catch(function (e) {
        console.error("[MediaHarvest] zip build failed:", e);
        showToast("Zip failed (" + e.message + "), downloading files individually instead.", "error");
        downloadIndividually(items);
      })
      .then(function () {
        zipBusy = false;
        btnDownloadAll.disabled = false;
        paintSelection();
      });
  }

  // ===== Event handlers (all via addEventListener — CSP-safe for Brave) =====
  filterInput.addEventListener("input", function () {
    textFilter = filterInput.value.trim();
    renderGrid();
  });

  for (var t = 0; t < tabs.length; t++) {
    tabs[t].addEventListener("click", function () {
      for (var j = 0; j < tabs.length; j++) {
        tabs[j].classList.remove("active");
        tabs[j].setAttribute("aria-pressed", "false");
      }
      this.classList.add("active");
      this.setAttribute("aria-pressed", "true");
      typeFilter = this.getAttribute("data-filter");
      renderGrid();
    });
  }

  minSizeSelect.addEventListener("change", function () {
    minSize = parseInt(minSizeSelect.value, 10) || 0;
    renderGrid();
  });

  autoDownloadToggle.addEventListener("change", function () {
    autoDownload = autoDownloadToggle.checked;
  });

  btnClear.addEventListener("click", function () {
    // Remember what was cleared so the next HAR resync (it still has these
    // in its log) doesn't just bring them straight back.
    dismissItems(mediaItems, dismissedHashes, clearedByUrl);
    persistDismissed();
    mediaItems = [];
    itemsByUrl = Object.create(null);
    selectedIds.clear();
    lastSelectedId = null;
    updateCounts();
    renderGrid();
  });

  btnClearSelection.addEventListener("click", function () {
    selectedIds.clear();
    lastSelectedId = null;
    paintSelection();
  });

  btnShowCleared.addEventListener("click", function () {
    var restored = restoreItems(dismissedHashes, clearedByUrl);
    persistDismissed();
    for (var i = 0; i < restored.length; i++) {
      itemsByUrl[restored[i].url] = restored[i];
    }
    mediaItems = mediaItems.concat(restored).sort(function (a, b) { return a.timestamp - b.timestamp; });
    updateCounts();
    renderGrid();
  });

  btnDownloadAll.addEventListener("click", downloadBatch);

  modalClose.addEventListener("click", closePreview);
  previewModal.addEventListener("click", function (e) {
    if (e.target === previewModal) closePreview();
  });
  document.addEventListener("keydown", function (e) {
    if (!previewModal.classList.contains("active")) return;
    if (e.key === "Escape") {
      closePreview();
      return;
    }
    if (e.key !== "Tab") return;
    var focusable = previewModal.querySelectorAll("button, video[controls]");
    var first = focusable[0];
    var last = focusable[focusable.length - 1];
    var active = document.activeElement;
    var outside = !previewModal.contains(active);
    if (e.shiftKey && (outside || active === first)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (outside || active === last)) {
      e.preventDefault();
      first.focus();
    }
  });

  modalDownload.addEventListener("click", function () {
    if (currentPreviewItem) downloadMedia(currentPreviewItem);
  });

  // ===== Init =====
  // Load the dismissed list first — otherwise the initial HAR backfill can
  // race ahead and re-add something the user already cleared last session.
  function startCapture() {
    attachNetworkListener();
    attachDataUriListener();
  }

  try {
    if (chrome.storage && chrome.storage.local) {
      chrome.storage.local.get(DISMISSED_STORAGE_KEY, function (result) {
        var stored = (result && result[DISMISSED_STORAGE_KEY]) || [];
        for (var i = 0; i < stored.length; i++) dismissedHashes.add(stored[i]);
        startCapture();
      });
    } else {
      startCapture();
    }
  } catch (e) {
    startCapture();
  }

  renderGrid();
})();
