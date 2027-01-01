# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added

- A "Show cleared" button brings back the files you cleared, with the count on the button.
- Each card has a checkbox. Shift+click selects a range, and "Download selected" downloads only the checked files that match the filters.

### Changed

- The grid updates in place while a page loads, so cards no longer flicker.
- "Download all" fetches up to 6 files at a time and reports how many failed.
- The preview dialog keeps Tab inside itself and closes with Escape.
- The build uses Vite 8, which needs Node.js 20.19 or newer.
- CI runs on Node 24.

### Fixed

- The grid no longer squeezes the cards when a page has many files.
- On phones, the preview on the landing page no longer breaks its labels across lines.
- TypeScript files from dev servers are no longer listed as videos, nor HTML pages whose address ends in `.jpg` as images.
- Downloads with a content type such as `image/png; charset=utf-8` get the right extension instead of `.bin`.
- Media served by addresses such as `photo.php` or `image.aspx` is saved with an extension that opens.
- Files with the same name no longer replace each other inside the zip, and names with `:` or `/` open on Windows.
- Pages with many images no longer slow the panel down: the grid is drawn once per frame, not once per item.
- The size shown on a card is updated when it arrives late.
- Videos loaded in parts show their full size, not the size of the first part.
- Preview and download buttons can be reached with the keyboard.
- The download button stays on screen when DevTools is docked to the side, and notices are readable over images.
- Requests that are blocked, missing or redirected no longer create empty cards, and a redirected picture is no longer listed twice.

### Security

- Development and build tools updated, which closes published security flaws.
