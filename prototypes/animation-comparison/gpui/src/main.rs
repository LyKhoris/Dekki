use gpui::{prelude::*, *};
use gpui_ce_motion::{Motion, MotionState, Spring, Target, Transition};
use serde::Deserialize;
use serde_json::json;
use std::{
    collections::HashMap,
    fs::{self, OpenOptions},
    io::Write,
    path::PathBuf,
    time::{Duration, Instant},
};
#[derive(Clone, Deserialize)]
struct Work {
    id: usize,
    width: f32,
    height: f32,
    bookmarks: u64,
    thumbnail: String,
    full: String,
    palette: Vec<String>,
}
#[derive(Deserialize)]
struct Manifest {
    items: Vec<Work>,
}
#[derive(Clone, Copy, Default)]
struct Rect {
    x: f32,
    y: f32,
    w: f32,
    h: f32,
}
struct Demo {
    items: Vec<Work>,
    root: PathBuf,
    start: Instant,
    last: Instant,
    log: Option<std::fs::File>,
    count: usize,
    available: usize,
    home: bool,
    filter: bool,
    shuffle: bool,
    energetic: bool,
    reduced: bool,
    performance: bool,
    scroll: f32,
    selected: Option<usize>,
    detail: bool,
    opened: Instant,
    source: Rect,
    overlay: MotionState,
    states: HashMap<usize, MotionState>,
    deal: Instant,
    deal_epoch: usize,
    hover: Option<usize>,
    stream: Option<Instant>,
    streamed: usize,
    stress: Option<Instant>,
    stress_step: usize,
    focus: FocusHandle,
    exit: f32,
    autorun: bool,
    mounted: usize,
    background: [f32; 3],
    old_detail: Option<usize>,
    lateral_direction: f32,
    exiting: Vec<(usize, Rect)>,
    exit_started: Instant,
    changed: Instant,
    pressed: Option<usize>,
    overlay_alpha: f32,
    action_states: HashMap<usize, MotionState>,
}
impl Demo {
    fn new(cx: &mut Context<Self>) -> Self {
        let root = PathBuf::from(std::env::var("DEKKI_ASSET_DIR").unwrap());
        let manifest: Manifest =
            serde_json::from_slice(&fs::read(root.join("manifest.json")).unwrap()).unwrap();
        let now = Instant::now();
        let exit_seconds: f32 = std::env::var("DEKKI_EXIT_AFTER")
            .ok()
            .and_then(|s| s.parse().ok())
            .unwrap_or(0.);
        if exit_seconds > 0. {
            let timer = cx
                .background_executor()
                .timer(Duration::from_secs_f32(exit_seconds));
            cx.spawn(async move |this, cx| {
                timer.await;
                this.update(cx, |this, cx| {
                    this.event("exit", json!({}));
                    cx.quit();
                })
                .ok();
            })
            .detach();
        }
        Self {
            items: manifest.items,
            root,
            start: now,
            last: now,
            log: std::env::var("DEKKI_LOG_PATH").ok().map(|p| {
                OpenOptions::new()
                    .create(true)
                    .append(true)
                    .open(p)
                    .unwrap()
            }),
            count: std::env::var("DEKKI_COUNT")
                .ok()
                .and_then(|s| s.parse().ok())
                .unwrap_or(5000),
            available: 4500,
            home: true,
            filter: false,
            shuffle: false,
            energetic: false,
            reduced: std::env::var("DEKKI_SYSTEM_REDUCED").unwrap_or_default() == "1",
            performance: false,
            scroll: 0.,
            selected: None,
            detail: false,
            opened: now,
            source: Rect::default(),
            overlay: MotionState::default(),
            states: HashMap::new(),
            deal: now,
            deal_epoch: 0,
            hover: None,
            stream: None,
            streamed: 0,
            stress: None,
            stress_step: 0,
            focus: cx.focus_handle(),
            exit: std::env::var("DEKKI_EXIT_AFTER")
                .ok()
                .and_then(|s| s.parse().ok())
                .unwrap_or(0.),
            autorun: std::env::var("DEKKI_AUTORUN").unwrap_or_default() == "1",
            mounted: 0,
            background: [17., 17., 22.],
            old_detail: None,
            lateral_direction: 1.,
            exiting: vec![],
            exit_started: now,
            changed: now,
            pressed: None,
            overlay_alpha: 0.,
            action_states: HashMap::new(),
        }
    }
    fn event(&mut self, event: &str, extra: serde_json::Value) {
        let value = json!({"host":"gpui-ce","event":event,"elapsed_ms":self.start.elapsed().as_secs_f64()*1000.,"available":self.available.min(self.count),"mounted":self.mounted,"selected":self.selected,"detail":self.detail,"extra":extra,"callback_interval_ms":extra.get("callback_interval_ms")});
        if let Some(f) = &mut self.log {
            writeln!(f, "{value}").ok();
        }
    }
    fn order(&self) -> Vec<usize> {
        let mut ids: Vec<_> = (0..self.available.min(self.count))
            .filter(|i| !self.filter || i % 3 != 0)
            .collect();
        if self.shuffle {
            ids.sort_by_key(|i| ((*i as u64 * 1103515245 + 20261020) & 0x7fffffff) as u32);
        } else {
            ids.sort_by_key(|i| std::cmp::Reverse(self.items[*i].bookmarks));
        }
        ids
    }
    fn layout(&self, w: f32) -> (Vec<(usize, Rect)>, f32) {
        let cols = ((w - 12.) / 232.).floor().max(1.) as usize;
        let cw = (w - 12. * (cols as f32 + 1.)) / cols as f32;
        let mut ys = vec![100.0f32; cols];
        let mut slots = vec![];
        for id in self.order() {
            let c = (0..cols).min_by(|a, b| ys[*a].total_cmp(&ys[*b])).unwrap();
            let item = &self.items[id];
            let natural = cw * item.height / item.width;
            let h = natural.min(400.);
            let width = h * item.width / item.height;
            slots.push((
                id,
                Rect {
                    x: 12. + c as f32 * (cw + 12.) + (cw - width) / 2.,
                    y: ys[c],
                    w: width,
                    h,
                },
            ));
            ys[c] += h + 12.;
        }
        (slots, ys.into_iter().fold(0., f32::max))
    }
    fn action(&mut self, a: &str, w: f32, h: f32) {
        self.changed = Instant::now();
        match a {
            "Open Deck" => {
                self.home = false;
                self.deal = Instant::now();
                self.deal_epoch += 1;
            }
            "Deal" => {
                self.home = false;
                self.deal = Instant::now();
                self.deal_epoch += 1;
                self.states.clear();
            }
            "Stream" => {
                self.stream = Some(Instant::now());
                self.streamed = 0;
            }
            "Shuffle" => self.shuffle = !self.shuffle,
            "Filter" => {
                if !self.filter {
                    let (slots, _) = self.layout(w);
                    self.exiting = slots
                        .into_iter()
                        .filter(|(id, r)| {
                            id % 3 == 0 && r.y + r.h > self.scroll && r.y < self.scroll + h
                        })
                        .map(|(id, r)| {
                            (
                                id,
                                Rect {
                                    y: r.y - self.scroll,
                                    ..r
                                },
                            )
                        })
                        .collect();
                    self.exit_started = Instant::now();
                }
                self.filter = !self.filter;
            }
            "Zoom" => {
                let (slots, _) = self.layout(w);
                if let Some((id, r)) = slots.iter().find(|(_, r)| r.y >= self.scroll + 100.) {
                    let same = self.selected.is_some();
                    self.selected = Some(*id);
                    self.source = Rect {
                        y: r.y - self.scroll,
                        ..*r
                    };
                    self.detail = true;
                    self.opened = Instant::now();
                    if !same {
                        self.overlay = MotionState::default();
                    }
                }
            }
            "Previous" | "Next" => {
                let order = self.order();
                self.old_detail = self.selected;
                self.lateral_direction = if a == "Next" { 1. } else { -1. };
                if let Some(id) = self.selected {
                    let pos = order.iter().position(|x| *x == id).unwrap_or(0);
                    self.selected = Some(
                        order[(pos + if a == "Next" { 1 } else { order.len() - 1 }) % order.len()],
                    );
                    self.opened = Instant::now();
                    let (slots, _) = self.layout(w);
                    if let Some((_, r)) = slots.iter().find(|(id, _)| Some(*id) == self.selected) {
                        self.source = Rect {
                            y: r.y - self.scroll,
                            ..*r
                        };
                    }
                }
            }
            "Back" => {
                self.detail = false;
            }
            "Energetic" => self.energetic = !self.energetic,
            "Reduced motion" => self.reduced = !self.reduced,
            "Performance" => self.performance = !self.performance,
            "Stress" => {
                self.home = false;
                self.stress = Some(Instant::now());
                self.stress_step = 0;
                self.action("Deal", w, h);
            }
            "Reset" => {
                self.available = 4500;
                self.scroll = 0.;
                self.filter = false;
                self.shuffle = false;
                self.detail = false;
                self.selected = None;
                self.states.clear();
                self.home = true;
                self.stress = None;
                self.stream = None;
            }
            _ => {}
        }
        self.event(a,json!({"width":w,"height":h,"energetic":self.energetic,"reduced":self.reduced,"performance":self.performance}));
    }
    fn sample(
        state: &mut MotionState,
        r: Rect,
        initial: Rect,
        opacity: f32,
        initial_opacity: f32,
        now: Duration,
        reduced: bool,
        energetic: bool,
        delay: f32,
    ) -> (Rect, f32) {
        let target = Target::default()
            .x(r.x)
            .y(r.y)
            .width(r.w.max(0.))
            .height(r.h.max(0.))
            .opacity(opacity);
        let init = Target::default()
            .x(initial.x)
            .y(initial.y)
            .width(initial.w.max(0.))
            .height(initial.h.max(0.))
            .opacity(initial_opacity);
        let frame = state.sample(
            Motion::new(target)
                .initial(init)
                .transition(Transition::Spring(
                    Spring::new(240., if energetic { 18. } else { 24. }, 1.).unwrap(),
                ))
                .delay(Duration::from_secs_f32(delay)),
            now,
            reduced,
        );
        let t = frame.target();
        (
            Rect {
                x: t.x_px(),
                y: t.y_px(),
                w: t.width_px().unwrap_or(r.w).max(1.),
                h: t.height_px().unwrap_or(r.h).max(1.),
            },
            t.alpha(),
        )
    }
}
impl Render for Demo {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let now = Instant::now();
        let elapsed = self.start.elapsed();
        let dt = now.duration_since(self.last).as_secs_f64() * 1000.;
        self.last = now;
        let sz = window.viewport_size();
        let w = f32::from(sz.width);
        let h = f32::from(sz.height);
        if self.exit > 0. && elapsed.as_secs_f32() > self.exit {
            self.event("exit", json!({}));
            cx.quit();
        }
        if self.autorun {
            self.autorun = false;
            self.event(
                "startup",
                json!({"width":w,"height":h,"count":self.count,"renderer":"GPUI native"}),
            );
            self.action("Stress", w, h);
        }
        if let Some(s) = self.stream {
            let n = (s.elapsed().as_millis() / 750).min(12) as usize;
            while self.streamed < n && self.available < self.count {
                self.available += 1;
                self.streamed += 1;
                self.event("arrival", json!({"id":self.available-1}));
            }
            if n == 12 {
                self.stream = None;
            }
        }
        if let Some(s) = self.stress {
            let t = s.elapsed().as_secs_f32();
            let stages = [
                (1.2, "Stream"),
                (8., "Zoom"),
                (8.18, "Back"),
                (8.34, "Zoom"),
                (8.79, "Next"),
                (9.09, "Previous"),
                (9.54, "Back"),
                (10.04, "Filter"),
                (10.54, "Shuffle"),
                (15., "stress-complete"),
            ];
            while self.stress_step < stages.len() && t >= stages[self.stress_step].0 {
                let a = stages[self.stress_step].1;
                self.stress_step += 1;
                self.action(a, w, h);
            }
            if t < 8. && t > 1.5 {
                self.scroll = ((t - 1.5) / 6.5 * std::f32::consts::PI).sin() * h * 3.;
            }
            if t >= 15. {
                self.stress = None;
            }
        }
        let (slots, total) = self.layout(w);
        self.scroll = self.scroll.clamp(0., (total - h).max(0.));
        let visible: Vec<_> = slots
            .iter()
            .filter(|(_, r)| r.y + r.h > self.scroll - 500. && r.y < self.scroll + h + 500.)
            .copied()
            .collect();
        self.mounted = visible.len();
        if elapsed.as_millis() % 250 < 20 {
            self.event(
                "callback",
                json!({"callback_interval_ms":dt,"width":w,"height":h}),
            );
        }
        let mut bg = 0x111116;
        let palette_ids: Vec<_> = if self.detail {
            self.selected.into_iter().collect()
        } else {
            visible
                .iter()
                .filter(|(_, r)| r.y + r.h > self.scroll && r.y < self.scroll + h)
                .map(|(id, _)| *id)
                .collect()
        };
        if !palette_ids.is_empty() {
            let mut channels = [0u64; 3];
            for id in &palette_ids {
                if let Ok(v) =
                    u32::from_str_radix(self.items[*id].palette[0].trim_start_matches('#'), 16)
                {
                    channels[0] += (v >> 16) as u64;
                    channels[1] += ((v >> 8) & 255) as u64;
                    channels[2] += (v & 255) as u64;
                }
            }
            let n = palette_ids.len() as u64;
            bg = ((channels[0] / n / 5) as u32) << 16
                | ((channels[1] / n / 5) as u32) << 8
                | (channels[2] / n / 5) as u32;
        }
        let blend = (dt as f32 / 1000.).min(1.);
        for c in 0..3 {
            let target = ((bg >> (16 - c * 8)) & 255) as f32;
            self.background[c] += (target - self.background[c]) * blend;
        }
        bg = ((self.background[0] as u32) << 16)
            | ((self.background[1] as u32) << 8)
            | self.background[2] as u32;
        let mut scene = div()
            .id("scene")
            .track_focus(&self.focus)
            .relative()
            .size_full()
            .overflow_hidden()
            .bg(rgb(bg))
            .text_color(rgb(0xffffff))
            .on_key_down(cx.listener(move |this, e: &KeyDownEvent, _, cx| {
                let a = match e.keystroke.key.as_str() {
                    "d" => "Deal",
                    "s" => "Stream",
                    "r" => "Shuffle",
                    "f" => "Filter",
                    "z" => "Zoom",
                    "p" => "Previous",
                    "n" => "Next",
                    "escape" => "Back",
                    "x" => "Stress",
                    "0" => "Reset",
                    "v" => "Energetic",
                    _ => "",
                };
                this.action(a, w, h);
                cx.notify();
            }))
            .on_scroll_wheel(cx.listener(move |this, e: &ScrollWheelEvent, _, cx| {
                this.changed = Instant::now();
                this.scroll -= f32::from(e.delta.pixel_delta(px(30.)).y);
                cx.notify();
            }));
        if self.home {
            scene = scene.child(
                div()
                    .absolute()
                    .left(px(w / 2. - 180.))
                    .top(px(150.))
                    .w(px(360.))
                    .child(img(self.root.join(&self.items[0].thumbnail)).w(px(360.)))
                    .child("Dekki — open the Deck"),
            );
        } else {
            for (index, (id, r)) in visible.iter().enumerate() {
                let screen = Rect {
                    y: r.y - self.scroll,
                    ..*r
                };
                let hovered = self.hover == Some(*id);
                let scale = if self.reduced {
                    1.
                } else if self.pressed == Some(*id) {
                    0.98
                } else if hovered {
                    if self.energetic { 1.05 } else { 1.035 }
                } else {
                    1.
                };
                let target = Rect {
                    x: screen.x - (scale - 1.) * r.w / 2.,
                    y: screen.y
                        - if hovered && !self.reduced {
                            if self.energetic { 9. } else { 6. }
                        } else {
                            0.
                        },
                    w: r.w * scale,
                    h: r.h * scale,
                };
                let initial = Rect {
                    x: screen.x + r.w * (if self.energetic { 0.09 } else { 0.05 }),
                    y: screen.y + if self.energetic { 60. } else { 40. },
                    w: r.w * if self.energetic { 0.82 } else { 0.9 },
                    h: r.h * if self.energetic { 0.82 } else { 0.9 },
                };
                let deal_visible = self.deal.elapsed().as_secs_f32() < 1.5
                    && screen.y + screen.h > 100.
                    && screen.y < h;
                let arrival = *id >= 4500 && !self.states.contains_key(id);
                let initial = if deal_visible || arrival {
                    initial
                } else {
                    target
                };
                let (p, alpha) = Self::sample(
                    self.states.entry(*id).or_default(),
                    target,
                    initial,
                    1.,
                    if deal_visible || arrival { 0. } else { 1. },
                    elapsed,
                    self.reduced,
                    self.energetic,
                    if deal_visible {
                        (index as f32 * if self.energetic { 0.045 } else { 0.03 })
                            .min(if self.energetic { 0.45 } else { 0.33 })
                    } else {
                        0.
                    },
                );
                let work_id = *id;
                let action_alpha = self
                    .action_states
                    .entry(*id)
                    .or_default()
                    .sample(
                        Motion::new(Target::default().opacity(if hovered { 1. } else { 0. }))
                            .initial(Target::default().opacity(0.))
                            .transition(Transition::Tween(
                                Duration::from_millis(120),
                                Default::default(),
                            )),
                        elapsed,
                        self.reduced,
                    )
                    .target()
                    .alpha();
                let hide =
                    self.selected == Some(*id) && (self.detail || self.overlay_alpha > 0.001);
                if hovered && !self.performance {
                    scene = scene.child(
                        div()
                            .absolute()
                            .left(px(p.x - 5.))
                            .top(px(p.y + 8.))
                            .w(px(p.w + 10.))
                            .h(px(p.h + 5.))
                            .bg(rgba(0x00000077)),
                    );
                }
                let card = div()
                    .id(("work", *id))
                    .absolute()
                    .left(px(p.x))
                    .top(px(p.y))
                    .w(px(p.w))
                    .h(px(p.h))
                    .opacity(if hide { 0. } else { alpha })
                    .cursor_pointer()
                    .child(img(self.root.join(&self.items[*id].thumbnail)).size_full())
                    .when(action_alpha > 0.001, |d| {
                        d.child(
                            div()
                                .absolute()
                                .bottom_0()
                                .left_0()
                                .bg(rgb(0x111116))
                                .opacity(action_alpha)
                                .child("Zoom ↗"),
                        )
                    })
                    .on_mouse_down(
                        MouseButton::Left,
                        cx.listener(move |this, _, _, cx| {
                            this.pressed = Some(work_id);
                            this.changed = Instant::now();
                            cx.notify();
                        }),
                    )
                    .on_mouse_up(
                        MouseButton::Left,
                        cx.listener(move |this, _, _, cx| {
                            this.pressed = None;
                            this.changed = Instant::now();
                            cx.notify();
                        }),
                    )
                    .on_hover(cx.listener(move |this, hover, _, cx| {
                        this.changed = Instant::now();
                        this.pressed = None;
                        this.hover = if *hover { Some(work_id) } else { None };
                        cx.notify();
                    }))
                    .on_click(cx.listener(move |this, _, _, cx| {
                        this.changed = Instant::now();
                        this.source = screen;
                        let same = this.selected.is_some();
                        this.selected = Some(work_id);
                        this.detail = true;
                        this.opened = Instant::now();
                        if !same {
                            this.overlay = MotionState::default();
                        }
                        this.event("Zoom", json!({"id":work_id}));
                        cx.notify();
                    }));
                scene = scene.child(card);
            }
        }
        let exit_alpha = if self.reduced {
            0.
        } else {
            (1. - self.exit_started.elapsed().as_secs_f32() / 0.1).max(0.)
        };
        if exit_alpha > 0. {
            for (id, r) in &self.exiting {
                scene = scene.child(
                    div()
                        .absolute()
                        .left(px(r.x))
                        .top(px(r.y))
                        .w(px(r.w))
                        .h(px(r.h))
                        .opacity(exit_alpha)
                        .child(img(self.root.join(&self.items[*id].thumbnail)).size_full()),
                );
            }
        } else {
            self.exiting.clear();
        }
        if let Some(id) = self.selected {
            let item = &self.items[id];
            let ratio = item.width / item.height;
            let dh = (h * 0.85).min(w * 0.85 / ratio);
            let dest = Rect {
                x: (w - dh * ratio) / 2.,
                y: (h - dh) / 2.,
                w: dh * ratio,
                h: dh,
            };
            let target = if self.detail { dest } else { self.source };
            let (p, alpha) = Self::sample(
                &mut self.overlay,
                target,
                self.source,
                if self.detail { 1. } else { 0. },
                0.,
                elapsed,
                self.reduced,
                self.energetic,
                0.,
            );
            self.overlay_alpha = alpha;
            if alpha > 0.001 {
                let full = self.opened.elapsed().as_millis() > 180;
                let lateral = if self.old_detail.is_some() && !self.reduced {
                    (self.opened.elapsed().as_secs_f32() / 0.28).min(1.)
                } else {
                    1.
                };
                let lateral_x = (1. - lateral) * w * self.lateral_direction;
                scene = scene.child(
                    div()
                        .absolute()
                        .inset_0()
                        .bg(rgba(0x00000088))
                        .opacity(alpha),
                );
                if lateral < 1. {
                    if let Some(old) = self.old_detail {
                        let old_item = &self.items[old];
                        let ratio = old_item.width / old_item.height;
                        let oh = (h * 0.85).min(w * 0.85 / ratio);
                        scene = scene.child(
                            div()
                                .absolute()
                                .left(px(
                                    (w - oh * ratio) / 2. - lateral * w * self.lateral_direction
                                ))
                                .top(px((h - oh) / 2.))
                                .w(px(oh * ratio))
                                .h(px(oh))
                                .opacity(1. - lateral)
                                .child(img(self.root.join(&old_item.thumbnail)).size_full()),
                        );
                    }
                }
                scene = scene.child(
                    div()
                        .absolute()
                        .left(px(p.x + lateral_x))
                        .top(px(p.y))
                        .w(px(p.w))
                        .h(px(p.h))
                        .opacity(alpha * lateral)
                        .child(
                            div()
                                .relative()
                                .size_full()
                                .child(img(self.root.join(&item.thumbnail)).size_full())
                                .when(full, |d| {
                                    d.child(
                                        div()
                                            .absolute()
                                            .inset_0()
                                            .opacity(
                                                ((self.opened.elapsed().as_secs_f32() - 0.18)
                                                    / 0.1)
                                                    .clamp(0., 1.),
                                            )
                                            .child(img(self.root.join(&item.full)).size_full()),
                                    )
                                }),
                        ),
                );
            }
        }
        let mut bar = div()
            .absolute()
            .top(px(8.))
            .left(px(8.))
            .right(px(8.))
            .flex()
            .flex_wrap()
            .gap(px(5.))
            .bg(rgb(0x111116))
            .p(px(6.));
        for a in [
            "Open Deck",
            "Deal",
            "Stream",
            "Shuffle",
            "Filter",
            "Zoom",
            "Previous",
            "Next",
            "Back",
            "Stress",
            "Reset",
            "Energetic",
            "Reduced motion",
            "Performance",
        ] {
            let active = match a {
                "Energetic" => self.energetic,
                "Reduced motion" => self.reduced,
                "Performance" => self.performance,
                _ => false,
            };
            bar = bar.child(
                div()
                    .id(a)
                    .p(px(5.))
                    .bg(rgb(if active { 0x7744bb } else { 0x292933 }))
                    .cursor_pointer()
                    .child(a)
                    .on_click(cx.listener(move |this, _, _, cx| {
                        this.action(a, w, h);
                        cx.notify();
                    })),
            );
        }
        bar = bar.child(format!(
            "{} available · {} mounted · {}",
            self.available.min(self.count),
            self.mounted,
            if self.detail { "Detail" } else { "Deck" }
        ));
        scene = scene.child(bar);
        if self.changed.elapsed().as_secs_f32() < 2.
            || self.stream.is_some()
            || self.stress.is_some()
        {
            window.request_animation_frame();
        }
        scene
    }
}
fn main() {
    gpui_platform::application().run(|cx: &mut App| {
        let bounds = Bounds::centered(None, size(px(1280.), px(800.)), cx);
        cx.open_window(
            WindowOptions {
                window_bounds: Some(WindowBounds::Windowed(bounds)),
                ..Default::default()
            },
            |window, cx| {
                window.set_window_title("Dekki · GPUI comparison PROTOTYPE");
                let view = cx.new(Demo::new);
                let focus = view.read(cx).focus.clone();
                window.focus(&focus, cx);
                view
            },
        )
        .unwrap();
        cx.activate(true);
    });
}
