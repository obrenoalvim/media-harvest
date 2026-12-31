<div align="center">

<img src=".github/logo.svg" alt="MediaHarvest logo" width="120" height="120">

# MediaHarvest

**A DevTools panel that captures every image and video a page loads.**<br>
Filter, preview and download them in one click. A Chrome and Brave extension.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![GitHub stars](https://img.shields.io/github/stars/obrenoalvim/media-harvest?style=flat&logo=github&color=3b82f6)](https://github.com/obrenoalvim/media-harvest/stargazers)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-4285F4?logo=googlechrome&logoColor=white)](public/extension/manifest.json)
[![Chrome | Brave](https://img.shields.io/badge/Chrome_%7C_Brave-DevTools-3b82f6)](#install-the-extension)

**English** · [Português](README.pt.md)

[What it does](#what-it-does) · [Install the extension](#install-the-extension) · [Features](#features) · [Structure](#structure) · [FAQ](#faq)

<img src=".github/social-preview.png" alt="media-harvest: Every image and video a page loads." width="860">

</div>

---

A Chrome/Brave DevTools extension that captures every image and video from a page's network requests, plus the landing page for it.

## What it does

Open DevTools on any page and the **MediaHarvest** tab lists every image and video the page loads, as the requests happen. Filter them, preview them, and download what you need.

## Install the extension

1. Go to `chrome://extensions` (or `brave://extensions`)
2. Enable **Developer mode**
3. **Load unpacked** and select `public/extension`
4. Open DevTools (F12) on any page. The **MediaHarvest** tab captures images and videos as they load, filterable and downloadable

## Features

- **Live capture** of images and videos from the page's network requests, with a "Listening" status
- **Filters** for images and videos, a size filter ("Any size"), and a search box for URL, domain or filename
- **Preview** each captured item before you download it
- **Select files** with the checkbox on each card, Shift+click for a range, then download only the selected ones
- **Download all filtered media** in one click, or download items individually
- **Auto-download** mode
- **Totals** for image count, video count and total size
- **Clear** captured media with one button, and **Show cleared** to bring back what you cleared
- Also picks up inline `data:` URI media

## Structure

- `public/extension/`: the DevTools extension itself (load this folder as an unpacked extension)
- `src/`, `index.html`: the marketing landing page (Vite + React + Tailwind)

## Landing page

Needs Node.js 20.19 or newer.

```bash
npm install
npm run dev      # dev server
npm run build    # production build
```

---

## FAQ

**Which browsers does it support?**
Chrome and Brave. It is a Manifest V3 extension, and the minimum Chrome version is 88.

**Why does it ask for access to all sites?**
The manifest requests host access to all URLs so the panel can see media requests on any site you open DevTools on. The other permissions are `downloads`, `storage` and `activeTab`.

**Can I download everything at once?**
Yes. Use the download-all button to save every item that matches your current filters.

**Is it on the Chrome Web Store?**
Not yet. Install it as an unpacked extension, as shown above.

## More developer tools by the same author

- [**youtube-live-analyzer**](https://github.com/obrenoalvim/youtube-live-analyzer): a Chrome extension that ranks the topics people discuss in a YouTube live chat.
- [**echoport**](https://github.com/obrenoalvim/echoport): a real-time localhost port scanner for developers.
- [**diff-viewer**](https://github.com/obrenoalvim/diff-viewer): compare two pieces of text and see what changed, in your browser.

## Contributing

Bug or idea? Open an issue or a PR. See [CONTRIBUTING.md](CONTRIBUTING.md) and the [changelog](CHANGELOG.md).

## License

[MIT](LICENSE)

---

<div align="center">

If MediaHarvest saved you a hunt through the Network tab, a ⭐ helps other people find it.

<sub>**Topics:** chrome-extension · devtools · media-downloader · image-downloader · video-downloader · manifest-v3 · brave-extension · network-inspector</sub>

</div>
