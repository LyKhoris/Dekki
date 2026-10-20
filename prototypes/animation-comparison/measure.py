#!/usr/bin/env python3
"""PROTOTYPE: serial native runs, resource samples and honest callback summaries."""
import argparse
import json
import math
import os
from pathlib import Path
import platform
import signal
import subprocess
import sys
import time

import psutil

ROOT = Path(__file__).resolve().parent


def quantile(values, probability):
    if not values:
        return None
    return sorted(values)[min(len(values)-1, math.ceil(probability*len(values))-1)]


def interval_summary(path):
    fields = {}
    events = {}
    if path.exists():
        for line in path.read_text().splitlines():
            try:
                event = json.loads(line)
            except ValueError:
                continue
            key = event.get("event", event.get("type", "unknown"))
            events[str(key)] = events.get(str(key), 0) + 1
            for name in ("callback_interval_ms", "frame_interval_ms", "interval_ms", "raster_ms", "build_ms"):
                value = event.get(name)
                if isinstance(value, (float, int)) and math.isfinite(value) and value >= 0:
                    fields.setdefault(name, []).append(value)
            # Web hosts flush a batch of requestAnimationFrame intervals.
            if key == "callback_interval_ms" and isinstance(event.get("samples"), list):
                fields.setdefault("callback_interval_ms", []).extend(
                    v for v in event["samples"] if isinstance(v, (float, int))
                    and math.isfinite(v) and v >= 0)
    return dict(events=events, samples={name: dict(count=len(v), median=quantile(v,.5),
        p95=quantile(v,.95), p99=quantile(v,.99), maximum=max(v),
        over_16_67ms=sum(x>16.67 for x in v), over_33_33ms=sum(x>33.33 for x in v))
        for name,v in fields.items()},
        caveat="Field names retain producer meaning. These are not measured display FPS; intervals may include intentional idle gaps.")


def run(candidate, count, seconds, output, skip_build=False):
    output.mkdir(parents=True, exist_ok=True)
    raw = output / "events.jsonl"
    raw.unlink(missing_ok=True)
    console = output / "console.log"
    command = [sys.executable,str(ROOT/"run.py"),candidate,"--count",str(count),
               "--autorun","--seconds",str(seconds),"--log",str(raw)]
    samples=[]
    with console.open("w") as log:
        env=os.environ.copy()
        if skip_build: env["DEKKI_SKIP_BUILD"]="1"
        process=subprocess.Popen(command,stdout=log,stderr=subprocess.STDOUT,start_new_session=True,env=env)
        observed={}
        started=time.monotonic()
        timeout=seconds+60
        while process.poll() is None and time.monotonic()-started < timeout:
            try:
                parent=psutil.Process(process.pid)
                tree=[parent]+parent.children(recursive=True)
            except psutil.NoSuchProcess:
                break
            rss=0;pss=0;cpu=0.;seen=[]
            for child in tree:
                try:
                    rss+=child.memory_info().rss
                    try:
                        pss+=child.memory_full_info().pss
                    except (AttributeError,psutil.AccessDenied):
                        pass
                    ct=child.cpu_times();total=ct.user+ct.system
                    identity=(child.pid,child.create_time())
                    cpu+=max(0,total-observed.get(identity,total))
                    observed[identity]=total
                    seen.append(dict(pid=child.pid,name=child.name()))
                except (psutil.NoSuchProcess,psutil.AccessDenied):
                    continue
            samples.append(dict(t=time.monotonic()-started,sum_rss_bytes=rss,
                sum_pss_bytes=pss,cpu_delta_seconds=cpu,processes=seen))
            time.sleep(.25)
        timed_out=process.poll() is None
        if timed_out:
            os.killpg(process.pid,signal.SIGTERM)
            try:process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                os.killpg(process.pid,signal.SIGKILL);process.wait()
    (output/"resources.json").write_text(json.dumps(samples,indent=2))
    result=dict(candidate=candidate,count=count,requested_seconds=seconds,build_skipped=skip_build,
        elapsed_seconds=time.monotonic()-started,exit_code=process.returncode,
        timed_out=timed_out,command=command,
        peak_sum_rss_bytes=max((s['sum_rss_bytes'] for s in samples),default=0),
        peak_sum_pss_bytes=max((s['sum_pss_bytes'] for s in samples),default=0),
        sampled_cpu_seconds=sum(s['cpu_delta_seconds'] for s in samples),
        timing=interval_summary(raw),
        limitations=["Includes launcher/server processes and any build if triggered; inspect console.",
            "Summed RSS can double-count shared pages; PSS is preferred when available.",
            "GPU time, physical presentation, input latency and visual quality are not measured.",
            "Focus/occlusion and concurrent system activity are not controlled by this script."])
    (output/"summary.json").write_text(json.dumps(result,indent=2))
    print(json.dumps(dict(candidate=candidate,exit_code=process.returncode,timed_out=timed_out,
                         output=str(output))),flush=True)
    return result


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("candidates",nargs="+",choices=["qt","flutter","electron","tauri","gpui"])
    parser.add_argument("--count",type=int,default=5000)
    parser.add_argument("--seconds",type=float,default=20)
    parser.add_argument("--runs",type=int,default=1)
    parser.add_argument("--skip-build",action="store_true",help="Launch already-built binaries; fails if unavailable.")
    parser.add_argument("--output",type=Path,default=ROOT/"results/raw"/time.strftime('%Y%m%d-%H%M%S'))
    args=parser.parse_args()
    args.output.mkdir(parents=True,exist_ok=True)
    gpu=subprocess.run(["lspci"],capture_output=True,text=True)
    host=dict(timestamp=time.strftime('%Y-%m-%dT%H:%M:%S%z'),platform=platform.platform(),
              graphics=[l for l in gpu.stdout.splitlines() if any(x in l for x in ['VGA','3D controller','Display controller'])],
              physical_presentation_measured=False,intel_uhd_certified=False)
    (args.output/"host.json").write_text(json.dumps(host,indent=2))
    results=[]
    for index in range(args.runs):
        order=args.candidates[index%len(args.candidates):]+args.candidates[:index%len(args.candidates)]
        for candidate in order:
            results.append(run(candidate,args.count,args.seconds,args.output/f"run-{index+1}-{candidate}",args.skip_build))
    return int(any(r['exit_code']!=0 or r['timed_out'] for r in results))


if __name__=="__main__":raise SystemExit(main())
