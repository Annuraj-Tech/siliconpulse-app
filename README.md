# SiliconPulse — GitHub & VLSI Internship Companion (PWA)

A modest, smart, offline-ready **Progressive Web App (PWA)** designed for mobile (**Android**) and desktop with both **Dark and Light modes** (plus System auto-match).

**Live App:** [annuraj-tech.github.io/siliconpulse-app](https://annuraj-tech.github.io/siliconpulse-app/)

---

## Features

- **Live GitHub Push Tracker (`Today` tab):**
  - Connects to GitHub's REST API for `@Annuraj-Tech` (editable in Settings) with **ETag / `If-None-Match` (`304 Not Modified`)** caching so unchanged refreshes do **not** consume your `60 req/hr` quota
  - Optional read-only **GitHub Personal Access Token** (stored strictly in local `localStorage`) boosts quota to **`5,000 req/hr`** and includes **private repo** pushes in your daily streak
  - Renders a lightweight inline **SVG 28-day contribution activity bar/heatmap** with tap-to-inspect daily counts
  - Shows **Pushed Today ✓** vs **Push Pending**, active streak days, pushes today, public repo count, countdown to midnight, live rate-limit readout, and offline cache fallback
- **Smart Daily Micro-Project Idea:** Rotates daily through 14 focused ECE ideas (Verilog RTL, FPGA/HLS, Verilog-A/sEKV, PCB, Embedded, Verification) with a `Shuffle` button
- **VLSI & Embedded Internship Hub (`Internships` tab):**
  - Compact **Quick Copy Links** bar at the top of the tab with 1-tap copy chips for your **GitHub**, **LinkedIn**, **Portfolio/Resume**, and **Email** (configured in Settings) with micro-haptic and toast confirmation
  - Pre-filtered one-tap searches for **LinkedIn Jobs**, **Unstop**, **Internshala**, **Naukri**, **Indeed India**, and **Wellfound**
  - Filter by track (`VLSI / RTL`, `Embedded`, `FPGA`, `Analog / PCB`) and recency (`24h` / `7d`)
  - Direct links to **12 official semiconductor & EDA career portals** (Texas Instruments, Qualcomm, Intel, AMD, NXP, STMicroelectronics, Infineon, Analog Devices, MediaTek, Micron, Synopsys, Cadence)
- **Automated Verified Live Feed (GitHub Actions + Zero-Dep Node.js):**
  - `.github/workflows/update-feeds.yml` runs every **12 hours** (and manually via `workflow_dispatch`)
  - `scripts/fetch-opportunities.js` queries public unauthenticated sources (**Unstop Public API**, **Devfolio Public API**, **Devpost JSON API**, **MLH Events**, **FOSSi Foundation / RISC-V / Tiny Tapeout / ChipIN (C2S) / IEEE Spectrum / Hackaday feeds**, and global + India **GitHub internship repos** including `SimplifyJobs/Summer2027-Internships`, `Paulie-Aditya/india-internships-and-fresher-jobs`, `zagaris/hardware-internships-2027`, and `resumax/tech-internships`)
  - Scores & prioritizes roles/events mentioning **India / Bengaluru / Hyderabad / Noida / Pune / Chennai / Remote** and core **VLSI / ASIC / Verilog / SystemVerilog / FPGA / Embedded / Firmware / PCB** terms, excludes noisy non-ECE titles, deduplicates URLs, **verifies HTTP `200`** on every link, attaches a **`India` / `Remote` / `Global` region badge**, and commits `data/live-opportunities.json`
  - Verified cards render in the **Jobs** and **Events** tabs with a **`Verified Live`** badge and 1-tap **`+ Track`** button alongside your static portal shortcuts
- **Dedicated Hackathons Hub (`Hackathons` tab):**
  - Header with live count badge of verified active hackathons
  - Filter by **`All`**, **`VLSI`**, **`Embedded`**, **`FPGA`**, **`Hardware`**, and **`Open`**
  - **Verified Live Hackathons** pulled strictly from hackathon-classified listings in `data/live-opportunities.json` with 1-tap **`+ Track`** buttons (pre-filling Tracker Track as **`Hackathon`**)
  - **Hackathon Platforms** (`Devpost`, `Devfolio`, `Unstop`, `MLH`, `HackerEarth`, `Kaggle / Hardware Challenges`) and **Flagship Hardware & VLSI Hackathons** (`Smart India Hackathon`, `Tiny Tapeout`, `IEEE CASS / VLSID Contests`, `RISC-V Challenges`, `ChipIN / C2S`)
- **Workshops, Conferences & Webinars (`Events` tab):**
  - Refocused exclusively on **Workshops**, **Conferences**, **Webinars**, and **Symposia** (no hackathon clutter)
  - Filter by **`All`**, **`VLSI`**, **`Embedded`**, **`Workshops`**, **`Conferences`**, and **`Webinars`**
  - Flagship programs including **IEEE VLSID**, **DAC**, **ICCAD**, **RISC-V Summit**, **Semiconductor Bootcamps / ChipIN (C2S)**, **TI University Program**, **AMD/Xilinx University Program**, and **IEEE Webinars Finder**
  - 1-tap **+ Track event** shortcut to save deadlines into your local Tracker
- **Local Application Tracker (`Tracker` tab):**
  - **`Smart Paste from Clipboard`** button at the top of the Save Internship modal auto-extracts any URL, detects the **Platform** from its domain (`linkedin.com` → `LinkedIn`, `unstop.com` → `Unstop`, etc.), and infers **Track**, **Role Title**, and **Company** from pasted text
  - Save roles, set deadlines & notes, tap or swipe to cycle `Saved → Applied → Interview → Offer`, and back up via **Export / Import JSON**
  - Displays color-coded deadline urgency pills (**`Due Today`**, **`3d left`**, **`Overdue`**), automatically sorts nearest upcoming deadlines to the top, and provides a **`Calendar Alert`** button that downloads a single-event `.ics` alarm for **9:00 AM the day before** the deadline (including the application URL)
- **Reliable Daily Phone Reminders (`Settings` tab):**
  - Default schedule: **9:00 AM** (VLSI & Embedded internships) & **9:00 PM** (GitHub push reminder) — both editable
  - **1-tap `.ics` Recurring Calendar Alarms** — guarantees native daily notifications on **Android / OriginOS 6** even when background browser tasks are killed
  - Optional in-app Web Notifications
- **OriginOS 6 Mobile UI/UX Polish:**
  - `touch-action: manipulation`, `-webkit-tap-highlight-color: transparent`, and `overscroll-behavior-y: none` for zero 300ms tap delay and no accidental browser pull-to-refresh
  - Spring-curve motion (`cubic-bezier(0.22, 1, 0.36, 1)`) for tab switches, bottom-sheet modals, and floating glass dock (`backdrop-filter: blur(16px)`)
  - Dynamic **Live Status Pill** morphing between **`Streak Active`**, **`Push Needed Before Midnight`**, and **`Offline Cached`**
  - Micro-haptics (`navigator.vibrate(8)`), custom **pull-down GitHub sync** gesture on `Today`, and **horizontal swipe gestures** on `Tracker` cards (swipe right → next status, swipe left → delete)
- **Android Share Target Support:** Share any posting directly from **LinkedIn**, **Unstop**, or **Chrome** to **SiliconPulse** on your phone to auto-open the Tracker modal pre-filled with the URL, title, platform, and smart-detected track (`VLSI / RTL`, `Embedded`, `FPGA`, `Analog / PCB`, `Hackathon`, or `Workshop`).
- **Unified Search, Filter & Sort (`Jobs` & `Hackathons` tabs):**
  - Debounced (`150ms`) instant search across live and static cards by title, company, skills (`Verilog`, `RTL`, `FPGA`, `PCB`, `Embedded`, `STM32`, `Python`), or platform (`/` keyboard shortcut on desktop)
  - Multi-criteria filter pills (`Domain`, `Region`, `Recency` on Jobs; `Theme`, `Mode`, `Status` on Hackathons), 4 sort modes (`Relevance`, `Deadline: Soonest`, `Newest Added`, `A → Z`), and 1-tap `Reset Filters`
  - Automatic expiration pruning (`deadline < today` removed every 12h + hidden instantly client-side) and `org + title` deduplication
  - Live cards display **deadline urgency pills** and smart **`✓ Tracked`** badges to prevent saving duplicate roles
- **Responsive Desktop & Mobile Design:**
  - Compact 6-tab floating dock on phones (`< 900px`)
  - Expands seamlessly into a fixed `240px` left sidebar, 2-column sticky `Today` dashboard, multi-column card grids, 4-column Tracker metrics, and centered dialog modals on laptops (`>= 900px`)
- **Modest Smart UI:** Clean slate/navy Dark Mode, crisp Light Mode, and full-screen standalone PWA mode

> **Why live filtered feeds instead of scraping?** LinkedIn and Unstop require authentication and restrict automated scraping. SiliconPulse keeps things honest, fast, and reliable by opening live pre-filtered searches straight inside your browser/app and letting you track every promising role locally.

---

## Install on Your Phone (Takes 30 Seconds)

1. Open **[https://annuraj-tech.github.io/siliconpulse-app/](https://annuraj-tech.github.io/siliconpulse-app/)** in **Google Chrome**.
2. Tap **Install** on the in-app banner (or Chrome **⋮ menu → Install app / Add to Home screen**).
3. Inside **Settings**, tap **Add Daily Phone Alarms (.ics)** and open the downloaded file with **Calendar** so your phone rings every day at **9:00 AM** and **9:00 PM** even when the app is closed.

---

## Project Structure

```text
siliconpulse-app/
├── index.html          # Mobile-first 6-tab app shell & modal sheet
├── styles.css          # Modest Light/Dark/System design system
├── app.js              # GitHub API tracker, feeds, CRUD tracker, .ics generator
├── manifest.json       # PWA manifest (standalone, portrait, maskable icons)
├── sw.js               # Offline-first service worker
├── data/
│   └── feeds.json      # Curated job platform searches, portals & daily ideas
├── icons/
│   ├── icon.svg        # Vector chip-pulse icon
│   ├── icon-192.png    # Android install icon
│   └── icon-512.png    # Splash & maskable icon
└── README.md
```
