# React + Motion in Electron and Tauri: firsthand animation evidence

Researched 2026-10-21. Scope: Dekki's expressive, energetic Linux art browser: virtualized masonry, live reordering, interruptible artwork zoom, springs, lateral navigation, progressive images and ambient colour. This report uses outside evidence only. Dekki's own prototypes, timing numbers and memory comparisons are excluded as unreliable at the user's direction. No new benchmarks were run.

## Assessment

**Electron + React + Motion is a credible choice if fast iteration on expressive motion is the priority.** The strongest relevant testimony comes from the creator of Kando, an unusually animated Linux desktop application, and from developers who improved graphics performance by moving Linux web interfaces from WebKitGTK to Electron. There is even a recent firsthand Intel UHD 620 result. This does not establish Electron as better than Qt or Flutter; those comparisons need their separate evidence.

**Tauri offers the same React/CSS/Motion authoring surface, but its Linux renderer adds a material risk for this particular app.** Tauri uses WebKitGTK on Linux; Windows Tauri experiences use a different engine. Its small installer and Rust backend do not establish smooth animation. These conclusions are inferences from the evidence below, rather than a vote count or a universal ranking.

## People discussing actual applications

### Kando — directly relevant animation and development testimony

**Person:** Simon Schneegans, creator/maintainer (`Schneegans`). **Dates:** discussion opened 2023-06-03; reaffirmed 2024-05-05. **App:** Kando, a graphical pie menu with substantial animated 2D content. **Hardware:** unspecified; discusses Linux explicitly.

He says he investigated Rust/GTK4, iced, Slint, Tauri and Qt. In his tests Electron's many animated shapes rendered similarly to Qt. He values CSS theme authoring, documentation, packaging and the larger potential contributor pool; learning another toolkit and reproducing its distribution plumbing would cost development time. His short description was **“trade-off between memory usage and development speed.”** This is an experienced creator's account, without a reproducible hardware benchmark. A separate user, `eMPee584`, praised its fluent animations on a modern desktop while noting memory cost. [Original discussion](https://github.com/orgs/kando-menu/discussions/58).

In 2024 Schneegans again identified Tauri's Linux rendering as his main blocker. The issue also contains user complaints about idle memory. That is evidence of a real resource tradeoff, not proof that high memory automatically causes animation stalls. [Maintainer response and user reports](https://github.com/kando-menu/kando/issues/410).

**Relevance to Dekki, inference:** this is unusually good evidence for rapidly developing a bespoke animated Linux interface in web technologies. Kando is not an image library and does not establish the cost of image decoding, thousands of artworks or animated masonry. Its implementation is not evidence that React itself makes rendering fast.

### Code: Terraform — actual Intel UHD evidence, with confounds

**Person:** developer posting as `investorsdream4u` in the official Steam announcement. **Date:** 2026-10-15. **App:** Code: Terraform, an interactive simulation with an editor, camera feed and animated map. **Hardware/OS:** Linux laptop with Intel UHD 620 and NVIDIA MX150; 3000×2000 display at 175% scaling.

The developer reports moving Linux rendering from WebKitGTK to Electron. With Intel graphics, a busy colony with editor and camera feed reportedly improved from **31 to 55 FPS**, and typing latency from roughly **750 to 9 ms**. These are developer measurements, not independent replication. The release also optimizes weather graphics, so the result cannot be attributed solely to replacing the browser engine. The old host is not identified as Tauri in this announcement. [Official announcement](https://steamcommunity.com/games/868160/announcements/detail/690897394695406346).

The author's handle, contents and publication timestamp were verified through [Valve's primary news API](https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=868160&count=15&maxlength=0); [SteamDB reproduces the announcement](https://steamdb.info/patchnotes/25961648/). The takeaway is that Electron can handle a demanding animated application on UHD 620, not that Dekki inherits those frame rates.

### Perihelion: Rogue Orbit — creator migrated Tauri to Electron

**Person:** `blaknite12`, creator. **Date:** Reddit displayed approximately two months before retrieval; exact date not recovered. **App:** Perihelion: Rogue Orbit, React + Canvas + Web Audio + a JavaScript ECS. **Hardware:** Linux testing on an old ThinkPad T430; Steam Deck support motivated the work. Exact T430 GPU not stated.

The creator reports 10–20 FPS on Linux gaming PCs under Tauri/WebKitGTK, followed by immediate performance/audio improvements in Electron. They also narrowed HUD updates, cached backgrounds and prewarmed audio; those are additional optimizations. Their conclusion was that **“consistency of runtime is far more important than a smaller build.”**

There was substantial integration work: the initial Steam overlay path copied bitmaps on the CPU and performed poorly on low powered devices, requiring native overlay hosts and hardware blitting. [Creator's full account](https://www.reddit.com/r/IndieDev/comments/1uztqcu/swapped_out_tauri_for_electron_to_get_decent/).

**Relevance, inference:** a concrete demonstration that a small Tauri package can perform worse than Electron on Linux, and that React can coexist with demanding animation on old hardware. A Canvas action game differs from a DOM image grid. The post's 120 FPS caption has no sufficiently specified hardware attribution to treat as a T430 measurement. Dekki does not need Steam overlay support.

### Kanri — user's Intel integrated graphics complaint

**Person:** `akza07`, user. **Date:** 2024-01-27 according to the indexed thread. **App:** Kanri, a Tauri Kanban app. **Hardware/OS:** eighth generation Core i5 with integrated graphics, EndeavourOS, latest AppImage at the time.

The user reports that Kanri renders sluggishly on Linux while working well on Windows. This is a firsthand report on a relevant hardware class; it lacks frame counts, an exact GPU model or a root cause. The claim about what the entire community experiences is the poster's assertion, not independently established. [Original report](https://www.reddit.com/r/linuxquestions/comments/1acbjru/how_improve_gtk_webview_performance_for_tauri_apps/).

**Relevance, inference:** useful counterevidence to assuming a Tauri interface will be equally smooth on Linux because it is smooth on Windows. It is historical evidence, not certification that current Kanri/Tauri remains slow.

### Lokus — positive Tauri development experience, weaker performance evidence

**Person:** `CodeWithInferno`, creator. **Date:** indexed as 2025; exact date not recovered. **App:** Lokus, a React/Tauri note app. **Hardware/OS:** unspecified.

The creator praises hot reload, startup and putting expensive search/graph work in Rust. They also describe Rust/JS debugging, serialization planning, ecosystem gaps and Linux quirks. Their claimed 60 FPS graph with 1,000+ nodes lacks hardware and methodology. Their comparison of Rust search with hypothetical JavaScript speed is not a controlled host comparison. Some commenters challenge the launch presentation and some of the claims. [Creator's post and discussion](https://www.reddit.com/r/rust/comments/1nvvoee/built_a_desktop_app_with_tauri_20_impressions/).

**Relevance, inference:** supports pleasant frontend iteration and a capable native computation backend; it does not establish performance on Intel UHD or Deck-style shared artwork transitions. Tauri has positive firsthand testimony, but this source is substantially weaker than an instrumented, hardware-specific report.

## The admired media apps: verify their actual stacks

### Seanime

The current project identifies **Seanime Denshi as Electron**, replacing the former Tauri desktop client in v3.0.0. The project's versioned changelog also records removing expensive background blur/glow in v3.4.1; reducing animation/subtitle lag in v3.5.2; and replacing drawers to avoid layout thrashing in v3.8.3. The migration entry does not say animation performance caused the migration. [First-party changelog](https://github.com/5rahim/seanime/blob/main/CHANGELOG.md).

Its frontend dependencies include React, Motion and React Virtuoso. This confirms a shipped media interface uses this general toolchain; it is not a developer's endorsement of Motion's ergonomics or a measured low-end result. [Frontend manifest](https://github.com/5rahim/seanime/blob/main/seanime-web/package.json).

**Inference:** Seanime is a much closer product reference than a generic chat client, and supports choosing this toolchain to build art/media interactions. Its maintenance history also shows the need to budget ambient effects and layout work.

### Tatakai

Snozxyx's current manifest identifies the desktop runtime as Electron and includes React, Framer Motion, GSAP, anime.js and TanStack Virtual, plus Vite development scripts and Linux AppImage/deb targets. These dependencies establish available building blocks, not which library powers every visible animation. [First-party manifest](https://github.com/Snozxyx/Tatakai/blob/main/package.json).

The named author is Snozxyx. There is no verified firsthand Intel UHD performance report here. Neither visual appeal nor a dependency list supplies one. Multiple projects use the name Tatakai; this report specifically means `Snozxyx/Tatakai`.

## Why the animation authoring surface matters

Motion supports layout/reordering through `layout`, shared elements through `layoutId`, and coordinated exits through `AnimatePresence`. Its documentation explicitly distinguishes interruptible actual-element layout animation from snapshot-based View Transitions. [Motion layout documentation](https://motion.dev/docs/react-layout-animations).

**Inference for Dekki:** these abstractions map directly to card reordering, artwork becoming a zoomed view, and reversing that motion mid-flight. Springs and gestures can be tuned within the same declarative frontend rather than implementing interpolation and shared-element coordination from scratch. This explains an iteration advantage; no creator testimony located quantifies the time saved implementing Dekki's exact interaction set.

Motion creator **Matt Perry**, in a 2025-11-05 technical article, explains why compositor animations survive busy main-thread work, while per-frame layout/paint and competing JavaScript create stalls. Compositor eligibility also varies by browser and property. This is primary technical guidance, not a particular shipped app's hardware benchmark. [Perry's performance article](https://motion.dev/magazine/web-animation-performance-tier-list).

For a virtualized grid, inference: preserve stable artwork identity, keep the zoomed artwork alive when its source card unmounts, and animate only the visible subset. A library cannot resolve image cache policy or virtualization identity for us. Ambient colours and blur deserve a separate effect budget because they can increase repaint/compositing cost even when movement uses transforms.

## Electron versus Tauri is a renderer and integration decision

Tauri documents WebKitGTK on Linux and Chromium-based WebView2 on Windows. Thus Windows Tauri praise does not establish Linux engine behaviour. [Tauri webview reference](https://tauri.app/reference/webview-versions/).

Tauri's AppImage documentation requires building against an appropriately old base system and explicitly discusses bundling media support. This is real Linux distribution work even though the frontend authoring surface is familiar. [Tauri AppImage documentation](https://tauri.app/distribute/appimage/).

Electron's maintainers describe renderer/main-thread blocking and unnecessary dependencies as common causes of unresponsive apps, and draw on experience with VS Code and Slack. Shipping Chromium does not eliminate those problems. [Electron performance guidance](https://www.electronjs.org/docs/latest/tutorial/performance).

Older WebKit failures must also be dated honestly: `aalhitennf` reported a drag-select/list workload freezing on Arch Linux/WebKitGTK 2.36 in April 2022 while Electron/Firefox worked. This named reproducer is unusually close to many selectable cards, but it is historical and the framework issue is closed. [Original issue and reproducer](https://github.com/tauri-apps/tauri/issues/3988). WebKitGTK has since changed: its 2.46 release notes announce a Skia renderer and graphics improvements. [WebKitGTK's release notes](https://webkitgtk.org/2024/09/17/webkitgtk2.46.0-released.html).

Electron also has low-end counterevidence: `UzUmAkI_NaRuTo` reported choppy simple SVG/CSS animations on a 2 GB Raspberry Pi 4 in May 2021 despite better behaviour in Firefox, across OS/acceleration attempts. The application is unnamed, ARM differs from Intel, and the report is old; it establishes a failure case rather than a current Electron verdict. [Original firsthand report](https://forums.raspberrypi.com/viewtopic.php?t=312637).

## Decision implications without more prototype tests

| Concern | Electron + React/Motion | Tauri + React/Motion |
|---|---|---|
| Expressive animation authoring | Strong direct API fit; Kando creator supports CSS-driven iteration; named media apps verify adoption | Same frontend ergonomics; Rust/JS boundary adds a separate concern |
| Linux animation predictability | Bundled Chromium reduces engine variance; real old-PC/UHD success cases exist | System WebKitGTK version/driver/packaging can alter behaviour; relevant Linux failure reports exist |
| Low-end performance | Plausible, not automatic; modern UHD success and older low-end failures both exist | Possible, but the directly relevant Intel-user evidence found here is negative and historical |
| Ambient art treatment | Seanime's history supports budgeting blur/glow; movement-only optimization is insufficient | Same frontend effect costs plus host-specific rendering considerations |
| Native/backend work | Native modules/process integration and packaging remain work | Rust backend is a clear strength for computation; does not accelerate DOM animation by itself |

The external record is enough to stop treating web stacks as an unknown experiment. **If choosing a web implementation for Dekki now, I would choose Electron over Tauri for Linux animation consistency**, accepting its runtime footprint. This is an evidence-based inference about this pair, not a conclusion that every Electron app is smooth or that Qt should automatically be replaced. The evidence does not contain a controlled comparison matching Dekki's full workload across all five candidate stacks.
