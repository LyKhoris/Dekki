// THROWAWAY native Flutter animation comparison; see shared CONTRACT.md.
import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/physics.dart';
import 'package:flutter/scheduler.dart';
import 'package:flutter/services.dart';

final env = Platform.environment;
late String assetDir;
late List<Map<String, dynamic>> corpus;
IOSink? logFile;
void logEvent(String event, [Map<String, dynamic> data = const {}]) {
  final line = jsonEncode({
    'timestamp': DateTime.now().toUtc().toIso8601String(),
    'event': event,
    ...data,
  });
  logFile?.writeln(line);
  if (event != 'frame') stdout.writeln(line);
}

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  assetDir = env['DEKKI_ASSET_DIR'] ?? '../shared/assets';
  corpus =
      (jsonDecode(await File('$assetDir/manifest.json').readAsString())['items']
              as List)
          .cast<Map<String, dynamic>>();
  final count = int.tryParse(env['DEKKI_COUNT'] ?? '5000') ?? 5000;
  corpus = corpus.take(count).toList();
  if (env['DEKKI_LOG_PATH'] case final String p) {
    await File(p).parent.create(recursive: true);
    logFile = File(p).openWrite();
  }
  logEvent('environment', {
    'toolkit': 'Flutter',
    'platform': Platform.operatingSystemVersion,
    'count': corpus.length,
    'measurement': 'Flutter FrameTiming; not compositor presentation',
  });
  SchedulerBinding.instance.addTimingsCallback((frames) {
    for (final f in frames) {
      logEvent('frame', {
        'build_ms': f.buildDuration.inMicroseconds / 1000,
        'raster_ms': f.rasterDuration.inMicroseconds / 1000,
        'frame_total_ms': f.totalSpan.inMicroseconds / 1000,
      });
    }
  });
  Duration? lastCallback;
  SchedulerBinding.instance.addPersistentFrameCallback((time) {
    if (lastCallback != null) {
      logEvent('frame', {
        'callback_interval_ms': (time - lastCallback!).inMicroseconds / 1000,
      });
    }
    lastCallback = time;
  });
  PaintingBinding.instance.imageCache.maximumSizeBytes = 64 * 1024 * 1024;
  runApp(const MaterialApp(debugShowCheckedModeBanner: false, home: Compare()));
  final seconds = double.tryParse(env['DEKKI_EXIT_AFTER'] ?? '');
  if (seconds != null) {
    Timer(Duration(milliseconds: (seconds * 1000).round()), () async {
      logEvent('exit');
      await logFile?.flush();
      exit(0);
    });
  }
}

class Compare extends StatefulWidget {
  const Compare({super.key});
  @override
  State<Compare> createState() => _CompareState();
}

class _CompareState extends State<Compare> with TickerProviderStateMixin {
  final scroll = ScrollController();
  late final AnimationController zoom = AnimationController.unbounded(
    vsync: this,
  )..addListener(() => setState(() {}));
  late final AnimationController deal = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1200),
  );
  late final AnimationController lateral = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 280),
    value: 1,
  )..addListener(() => setState(() {}));
  int outgoingId = -1;
  Rect outgoingRect = Rect.zero;
  final Map<int, int> dealIndices = {};
  final focus = FocusNode();
  bool opened = false,
      filter = false,
      shuffled = false,
      energetic = false,
      reduced = false,
      performance = false,
      closing = false,
      full = false;
  int available = 0,
      selected = -1,
      mountedCount = 0,
      passDirection = 1,
      passKey = 0;
  List<int> order = [];
  Map<int, Rect> positions = {};
  Map<int, Rect> exiting = {};
  Rect source = Rect.zero;
  Rect? targetOverride;
  Size viewport = const Size(1280, 650);
  Size windowSize = const Size(1280, 800);
  Timer? streamTimer;
  int generation = 0;
  @override
  void initState() {
    super.initState();
    reset();
    scroll.addListener(() => setState(() {}));
    WidgetsBinding.instance.addPostFrameCallback((_) {
      focus.requestFocus();
      if (env['DEKKI_AUTORUN'] == '1') stress();
    });
  }

  @override
  void dispose() {
    streamTimer?.cancel();
    zoom.dispose();
    lateral.dispose();
    deal.dispose();
    scroll.dispose();
    focus.dispose();
    super.dispose();
  }

  void event(String action) {
    logEvent('action', {
      'action': action,
      'available': available,
      'mounted': mountedCount,
      'selected': selected,
      'viewport': [viewport.width, viewport.height],
      'window': [windowSize.width, windowSize.height],
      'scroll': scroll.hasClients ? scroll.offset : 0,
      'energetic': energetic,
      'reduced': reduced,
      'performance': performance,
    });
  }

  void reset() {
    generation++;
    streamTimer?.cancel();
    available = corpus.length <= 60
        ? corpus.length
        : math.min(4500, corpus.length);
    opened = false;
    filter = false;
    shuffled = false;
    selected = -1;
    outgoingId = -1;
    lateral.value = 1;
    dealIndices.clear();
    zoom.value = 0;
    reorder();
    if (scroll.hasClients) scroll.jumpTo(0);
    event('reset');
    setState(() {});
  }

  void reorder() {
    final before = List<int>.from(order);
    order = List.generate(
      available,
      (i) => i,
    ).where((i) => !filter || corpus[i]['id'] % 3 != 0).toList();
    for (final id in before.where((id) => !order.contains(id))) {
      if (positions[id] case final Rect rect) exiting[id] = rect;
    }
    if (exiting.isNotEmpty) {
      Future.delayed(const Duration(milliseconds: 350), () {
        if (mounted) setState(() => exiting.clear());
      });
    }
    order.sort(
      (a, b) => shuffled
          ? (((corpus[a]['id'] * 1103515245 + 20261020) & 0x7fffffff) as int)
                .compareTo(
                  (corpus[b]['id'] * 1103515245 + 20261020) & 0x7fffffff,
                )
          : (corpus[b]['bookmarks'] as int).compareTo(
              corpus[a]['bookmarks'] as int,
            ),
    );
  }

  void doDeal() {
    final offset = scroll.hasClients ? scroll.offset : 0.0;
    dealIndices.clear();
    for (final id in order) {
      final r = positions[id];
      if (r != null && r.bottom > offset && r.top < offset + viewport.height) {
        dealIndices[id] = dealIndices.length;
      }
    }
    setState(() => opened = true);
    deal.duration = Duration(milliseconds: energetic ? 1450 : 1200);
    deal.forward(from: 0);
    event('deal');
  }

  void stream() {
    streamTimer?.cancel();
    int n = 0;
    streamTimer = Timer.periodic(const Duration(milliseconds: 750), (t) {
      if (n++ >= 12 || available >= corpus.length) {
        t.cancel();
        return;
      }
      setState(() {
        available++;
        reorder();
      });
      event('arrival');
    });
    event('stream');
  }

  void spring(double target) {
    closing = target == 0;
    if (reduced) {
      zoom.value = target;
      if (target == 0) selected = -1;
      setState(() {});
      return;
    }
    zoom
        .animateWith(
          SpringSimulation(
            SpringDescription(
              mass: 1,
              stiffness: 240,
              damping: energetic ? 18 : 24,
            ),
            zoom.value,
            target,
            zoom.velocity,
          ),
        )
        .then((_) {
          if (closing && mountedCount > 0 && zoom.value.abs() < .01) {
            setState(() => selected = -1);
          }
        });
  }

  Rect sourceRect(int id) {
    final slot = positions[id] ?? Rect.fromLTWH(20, 20, 220, 300);
    final artWidth = math.min(
      slot.width,
      slot.height *
          (corpus[id]['width'] as num) /
          (corpus[id]['height'] as num),
    );
    return Rect.fromLTWH(
      slot.left + (slot.width - artWidth) / 2,
      slot.top,
      artWidth,
      slot.height,
    ).shift(Offset(0, -(scroll.hasClients ? scroll.offset : 0.0)));
  }

  void open(int id) {
    if (selected != id) {
      final previous = selected >= 0 ? presentationRect() : null;
      source = previous ?? sourceRect(id);
      targetOverride = null;
      outgoingId = -1;
      lateral.value = 1;
      selected = id;
      zoom.value = 0;
      full = false;
      final token = id;
      Future.delayed(const Duration(milliseconds: 180), () {
        if (mounted && selected == token) {
          setState(() => full = true);
          event('full-request');
        }
      });
    }
    if (targetOverride != null) {
      final current = presentationRect();
      final v = zoom.value;
      if ((1 - v).abs() > .001) {
        source = solveEndpoint(current, targetRect(id), v);
      } else {
        source = current;
        zoom.value = 0;
      }
      targetOverride = null;
    }
    setState(() => opened = true);
    spring(1);
    event('zoom');
  }

  void back() {
    if (selected >= 0) {
      final current = presentationRect();
      final destination = sourceRect(selected);
      if (zoom.value.abs() > .001) {
        targetOverride = solveEndpoint(current, destination, 1 - zoom.value);
      }
      source = destination;
      spring(0);
      event('back');
    } else {
      setState(() => opened = false);
    }
  }

  void browse(int d) {
    if (order.isEmpty) return;
    if (selected < 0) {
      open(order.first);
      return;
    }
    final at = order.indexOf(selected);
    final next = order[(at + d) % order.length];
    final oldRect = presentationRect();
    final oldId = selected;
    setState(() {
      outgoingId = oldId;
      outgoingRect = oldRect;
      selected = next;
      source = sourceRect(next);
      targetOverride = null;
      zoom.value = 1;
      full = false;
      passDirection = d;
      passKey++;
    });
    lateral.duration = Duration(milliseconds: reduced ? 80 : 280);
    lateral.forward(from: 0);
    final token = next;
    Future.delayed(const Duration(milliseconds: 180), () {
      if (mounted && selected == token) setState(() => full = true);
    });
    event(d > 0 ? 'next' : 'previous');
  }

  void stress() {
    final token = ++generation;
    doDeal();
    event('stress-start');
    void later(int ms, VoidCallback action) {
      Future.delayed(Duration(milliseconds: ms), () {
        if (mounted && generation == token) action();
      });
    }

    later(1200, stream);
    for (int i = 0; i < 12; i++) {
      later(1600 + i * 500, () {
        if (scroll.hasClients) {
          scroll.animateTo(
            (i < 6 ? i : 11 - i) * viewport.height * .5,
            duration: const Duration(milliseconds: 450),
            curve: Curves.linear,
          );
        }
      });
    }
    later(8000, () {
      final visible = order.where(
        (i) => (positions[i]?.bottom ?? 0) > scroll.offset,
      );
      if (visible.isNotEmpty) open(visible.first);
    });
    later(8180, back);
    later(8340, () {
      if (selected >= 0) open(selected);
    });
    later(8790, () => browse(1));
    later(9090, () => browse(-1));
    later(9540, back);
    later(10000, () => action('Filter'));
    later(10500, () => action('Shuffle'));
    later(15000, () => event('stress-finish'));
  }

  void action(String a) {
    switch (a) {
      case 'Open Deck':
      case 'Deal':
        doDeal();
      case 'Stream':
        stream();
      case 'Shuffle':
        setState(() {
          shuffled = !shuffled;
          reorder();
        });
      case 'Filter':
        setState(() {
          filter = !filter;
          reorder();
        });
      case 'Zoom':
        if (order.isNotEmpty) open(selected < 0 ? order.first : selected);
      case 'Previous':
        browse(-1);
      case 'Next':
        browse(1);
      case 'Back':
        back();
      case 'Stress':
        stress();
      case 'Reset':
        reset();
    }
    event(a);
  }

  Color palette(int id) {
    final s = corpus[id]['palette'][0] as String;
    return Color(int.parse(s.substring(1), radix: 16) | 0xff000000);
  }

  Widget image(int id, {bool high = false}) => Image.file(
    File('$assetDir/${corpus[id][high ? 'full' : 'thumbnail']}'),
    fit: BoxFit.contain,
    gaplessPlayback: true,
    filterQuality: FilterQuality.low,
    cacheWidth: high ? 1600 : 440,
    frameBuilder: high
        ? (context, child, frame, synchronous) => TweenAnimationBuilder<double>(
            tween: Tween(begin: 0, end: frame == null ? 0 : 1),
            duration: Duration(milliseconds: reduced ? 80 : 180),
            builder: (_, v, child) => Opacity(opacity: v, child: child),
            child: child,
          )
        : null,
    errorBuilder: (_, e, st) => ColoredBox(color: palette(id)),
  );
  Widget art(int id) => Stack(
    fit: StackFit.expand,
    children: [
      image(id),
      AnimatedOpacity(
        opacity: full ? 1 : 0,
        duration: Duration(milliseconds: reduced ? 80 : 180),
        child: full ? image(id, high: true) : const SizedBox(),
      ),
    ],
  );
  @override
  Widget build(BuildContext context) {
    windowSize = MediaQuery.sizeOf(context);
    if (MediaQuery.disableAnimationsOf(context)) reduced = true;
    return Scaffold(
      backgroundColor: const Color(0xff111116),
      body: SafeArea(
        child: Focus(
          focusNode: focus,
          onKeyEvent: (_, e) {
            if (e is! KeyDownEvent) return KeyEventResult.ignored;
            final m = {
              LogicalKeyboardKey.keyD: 'Deal',
              LogicalKeyboardKey.keyS: 'Stream',
              LogicalKeyboardKey.keyR: 'Shuffle',
              LogicalKeyboardKey.keyF: 'Filter',
              LogicalKeyboardKey.keyZ: 'Zoom',
              LogicalKeyboardKey.keyP: 'Previous',
              LogicalKeyboardKey.keyN: 'Next',
              LogicalKeyboardKey.escape: 'Back',
              LogicalKeyboardKey.keyX: 'Stress',
              LogicalKeyboardKey.digit0: 'Reset',
            };
            if (e.logicalKey == LogicalKeyboardKey.keyV) {
              setState(() => energetic = !energetic);
              return KeyEventResult.handled;
            }
            if (m[e.logicalKey] != null) {
              action(m[e.logicalKey]!);
              return KeyEventResult.handled;
            }
            return KeyEventResult.ignored;
          },
          child: Column(
            children: [
              Wrap(
                spacing: 4,
                children: [
                  for (final a in [
                    'Open Deck',
                    'Deal',
                    'Stream',
                    'Shuffle',
                    'Filter',
                    'Zoom',
                    'Previous',
                    'Next',
                    'Back',
                    'Stress',
                    'Reset',
                  ])
                    TextButton(onPressed: () => action(a), child: Text(a)),
                  for (final label in [
                    'Energetic',
                    'Reduced motion',
                    'Performance',
                  ])
                    FilterChip(
                      label: Text(label),
                      selected: label == 'Energetic'
                          ? energetic
                          : label == 'Performance'
                          ? performance
                          : reduced,
                      onSelected: (v) => setState(() {
                        if (label == 'Energetic') {
                          energetic = v;
                        } else if (label == 'Performance') {
                          performance = v;
                        } else {
                          reduced = v;
                        }
                      }),
                    ),
                ],
              ),
              Text(
                'FLUTTER PROTOTYPE • ${order.length} works • mounted $mountedCount • selected $selected • ${opened ? 'Deck' : 'Home'}',
                style: const TextStyle(color: Colors.white70),
              ),
              Expanded(
                child: LayoutBuilder(
                  builder: (context, c) {
                    viewport = Size(c.maxWidth, c.maxHeight);
                    return deck(context);
                  },
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget deck(BuildContext context) {
    final columns = math.max(1, ((viewport.width + 12) / 232).floor());
    final width = (viewport.width - 12 * (columns + 1)) / columns;
    final ys = List<double>.filled(columns, 12);
    final old = positions;
    positions = {};
    for (final id in order) {
      final col = ys.indexOf(ys.reduce(math.min));
      final ratio =
          (corpus[id]['height'] as num) / (corpus[id]['width'] as num);
      final h = math.min(400.0, width * ratio);
      positions[id] = Rect.fromLTWH(12 + col * (width + 12), ys[col], width, h);
      ys[col] += h + 12;
    }
    final offset = scroll.hasClients ? scroll.offset : 0;
    final visible = order.where((i) {
      final r = positions[i]!;
      return r.bottom > offset - 400 && r.top < offset + viewport.height + 400;
    }).toList();
    mountedCount = visible.length;
    Color bg = const Color(0xff111116);
    if (selected >= 0) {
      bg = Color.lerp(bg, palette(selected), .25)!;
    } else if (visible.isNotEmpty) {
      final onScreen = visible
          .where(
            (i) =>
                positions[i]!.bottom > offset &&
                positions[i]!.top < offset + viewport.height,
          )
          .toList();
      if (onScreen.isNotEmpty) {
        double r = 0, g = 0, b = 0;
        for (final id in onScreen) {
          final c = palette(id);
          r += c.r;
          g += c.g;
          b += c.b;
        }
        bg = Color.lerp(
          bg,
          Color.from(
            alpha: 1,
            red: r / onScreen.length,
            green: g / onScreen.length,
            blue: b / onScreen.length,
          ),
          .25,
        )!;
      }
    }
    return AnimatedContainer(
      duration: Duration(milliseconds: reduced ? 80 : 1000),
      color: bg,
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          if (!opened)
            Center(
              child: GestureDetector(
                onTap: doDeal,
                child: SizedBox(
                  width: 250,
                  height: 340,
                  child: Stack(
                    fit: StackFit.expand,
                    children: [
                      image(order.first),
                      const Align(
                        alignment: Alignment.bottomCenter,
                        child: Text(
                          'OPEN DECK',
                          style: TextStyle(color: Colors.white, fontSize: 28),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            )
          else
            SingleChildScrollView(
              controller: scroll,
              child: SizedBox(
                height: ys.reduce(math.max),
                child: Stack(
                  clipBehavior: Clip.none,
                  children: [
                    for (final entry in exiting.entries.where(
                      (e) =>
                          e.value.bottom > offset - 400 &&
                          e.value.top < offset + viewport.height + 400,
                    ))
                      Positioned.fromRect(
                        rect: entry.value,
                        child: TweenAnimationBuilder<double>(
                          key: ValueKey('exit-${entry.key}'),
                          tween: Tween(begin: 1, end: 0),
                          duration: Duration(milliseconds: reduced ? 80 : 300),
                          builder: (_, v, child) =>
                              Opacity(opacity: v, child: child),
                          child: image(entry.key),
                        ),
                      ),
                    for (int index = 0; index < visible.length; index++)
                      card(
                        visible[index],
                        index,
                        positions[visible[index]]!,
                        old[visible[index]],
                      ),
                  ],
                ),
              ),
            ),
          if (selected >= 0) ...[
            Positioned.fill(
              child: IgnorePointer(
                child: ColoredBox(
                  color: Colors.black.withValues(
                    alpha: .72 * zoom.value.clamp(0, 1),
                  ),
                ),
              ),
            ),
            detail(),
          ],
        ],
      ),
    );
  }

  Widget card(int id, int index, Rect r, Rect? previous) => AnimatedPositioned(
    key: ValueKey(id),
    duration: Duration(milliseconds: reduced ? 0 : 350),
    curve: Curves.easeOutBack,
    left: r.left,
    top: r.top,
    width: r.width,
    height: r.height,
    child: AnimatedBuilder(
      animation: deal,
      builder: (_, child) {
        final elapsed = deal.value * (energetic ? 1450 : 1200);
        final delay = math.min(
          (dealIndices[id] ?? 0) * (energetic ? 45 : 30),
          energetic ? 450 : 330,
        );
        final t = reduced || !dealIndices.containsKey(id)
            ? 1.0
            : ((elapsed - delay) / (energetic ? 1000 : 850)).clamp(0.0, 1.0);
        final eased = Curves.easeOutBack.transform(t);
        return Opacity(
          opacity: selected == id ? 0 : t,
          child: Transform.translate(
            offset: Offset(0, (1 - eased) * (energetic ? 60 : 40)),
            child: Transform.scale(
              scale:
                  (energetic ? 0.82 : 0.9) + (energetic ? 0.18 : 0.1) * eased,
              child: child,
            ),
          ),
        );
      },
      child: HoverCard(
        id: id,
        energetic: energetic,
        reduced: reduced,
        performance: performance,
        onTap: () => open(id),
        child: TweenAnimationBuilder<double>(
          tween: Tween(begin: 0, end: 1),
          duration: Duration(milliseconds: reduced ? 80 : 350),
          builder: (_, v, child) => Opacity(
            opacity: v,
            child: Transform.translate(
              offset: Offset(0, (1 - v) * 20),
              child: child,
            ),
          ),
          child: image(id),
        ),
      ),
    ),
  );
  // Solve current = result*(1-weight) + fixed*weight componentwise.
  Rect solveEndpoint(Rect current, Rect fixed, double weight) => Rect.fromLTRB(
    (current.left - fixed.left * weight) / (1 - weight),
    (current.top - fixed.top * weight) / (1 - weight),
    (current.right - fixed.right * weight) / (1 - weight),
    (current.bottom - fixed.bottom * weight) / (1 - weight),
  );

  Rect targetRect(int id) {
    final ratio = (corpus[id]['width'] as num) / (corpus[id]['height'] as num);
    double h = viewport.height * .85, w = h * ratio;
    if (w > viewport.width * .85) {
      w = viewport.width * .85;
      h = w / ratio;
    }
    return Rect.fromLTWH(
      (viewport.width - w) / 2,
      (viewport.height - h) / 2,
      w,
      h,
    );
  }

  Rect presentationRect() {
    final base = Rect.lerp(
      source,
      targetOverride ?? targetRect(selected),
      zoom.value,
    )!;
    return base.shift(
      Offset(passDirection * viewport.width * .25 * (1 - lateral.value), 0),
    );
  }

  Widget detail() {
    Widget layer(int id, Rect rect, double opacity, Widget child) => Positioned(
      left: rect.left,
      top: rect.top,
      width: math.max(1, rect.width),
      height: math.max(1, rect.height),
      child: Opacity(
        opacity: opacity.clamp(0, 1),
        child: GestureDetector(onTap: back, child: child),
      ),
    );
    return Positioned.fill(
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          if (outgoingId >= 0 && lateral.value < 1)
            layer(
              outgoingId,
              outgoingRect.shift(
                Offset(
                  -passDirection * viewport.width * .25 * lateral.value,
                  0,
                ),
              ),
              1 - lateral.value,
              image(outgoingId),
            ),
          layer(selected, presentationRect(), lateral.value, art(selected)),
        ],
      ),
    );
  }
}

class HoverCard extends StatefulWidget {
  final int id;
  final bool energetic, reduced, performance;
  final VoidCallback onTap;
  final Widget child;
  const HoverCard({
    super.key,
    required this.id,
    required this.energetic,
    required this.reduced,
    required this.performance,
    required this.onTap,
    required this.child,
  });
  @override
  State<HoverCard> createState() => _HoverCardState();
}

class _HoverCardState extends State<HoverCard> {
  bool hover = false, press = false;
  @override
  Widget build(BuildContext context) => MouseRegion(
    onEnter: (_) => setState(() => hover = true),
    onExit: (_) => setState(() {
      hover = false;
      press = false;
    }),
    child: GestureDetector(
      onTap: widget.onTap,
      onTapDown: (_) => setState(() => press = true),
      onTapCancel: () => setState(() => press = false),
      onTapUp: (_) => setState(() => press = false),
      child: AnimatedContainer(
        duration: Duration(milliseconds: widget.reduced ? 0 : 160),
        curve: Curves.easeOutBack,
        transform: Matrix4.identity()
          ..translateByDouble(
            0,
            hover ? -(widget.energetic ? 9.0 : 6.0) : 0,
            0,
            1,
          )
          ..scaleByDouble(
            press
                ? 0.98
                : hover
                ? (widget.energetic ? 1.05 : 1.035)
                : 1,
            press
                ? 0.98
                : hover
                ? (widget.energetic ? 1.05 : 1.035)
                : 1,
            1,
            1,
          ),
        decoration: BoxDecoration(
          boxShadow: widget.performance || !hover
              ? []
              : [
                  const BoxShadow(
                    color: Colors.black54,
                    blurRadius: 16,
                    offset: Offset(0, 8),
                  ),
                ],
        ),
        child: Stack(
          fit: StackFit.expand,
          children: [
            widget.child,
            Positioned(
              right: 8,
              bottom: 8,
              child: AnimatedOpacity(
                opacity: hover ? 1 : 0,
                duration: const Duration(milliseconds: 120),
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    color: Colors.black87,
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Padding(
                    padding: const EdgeInsets.all(8),
                    child: Text(
                      '↗  ${widget.id}',
                      style: const TextStyle(color: Colors.white),
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    ),
  );
}
