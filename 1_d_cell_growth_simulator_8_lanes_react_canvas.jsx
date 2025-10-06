import React, { useEffect, useRef, useState } from "react";

/**
 * 1D Cell Growth Simulator (4 lanes, equal-length divisions)
 * ---------------------------------------------------------
 * Each lane has its own local x-axis: the distance between two division boundaries
 * (multiples of tdoubling) is FIXED to `pxPerDivision` pixels regardless of tdoubling.
 * Particles are placed at multiples of timport and mapped by x = (t/tdoubling)*pxPerDivision.
 *
 * Controls:
 * - Play/Pause, Reset
 * - Speed (sim minutes per second)
 * - Division width (pixels per doubling interval)
 * - Per-lane tdoubling and timport
 */

function useRAF(callback, isRunning) {
  const cbRef = useRef(callback);
  cbRef.current = callback;
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      cbRef.current();
      raf = requestAnimationFrame(tick);
    };
    if (isRunning) raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isRunning]);
}

const defaultLanes = new Array(4).fill(0).map((_, i) => ({
  name: `Lane ${i + 1}`,
  tdoubling: 20 + i * 5, // minutes
  timport: 3 + (i % 2), // minutes
}));

export default function OneDCellGrowthSimulator() {
  // Simulation state
  const [running, setRunning] = useState(true);
  const [speed, setSpeed] = useState(1); // minutes per second
  const [pxPerDivision, setPxPerDivision] = useState(140); // pixels per doubling interval
  const [lanes, setLanes] = useState(defaultLanes);

  const [simMin, setSimMin] = useState(0); // simulated minutes elapsed (global time)
  const lastTsRef = useRef(performance.now());

  // Advance simulation time with RAF
  useRAF(() => {
    const now = performance.now();
    const dt = (now - lastTsRef.current) / 1000; // seconds
    lastTsRef.current = now;
    setSimMin((m) => m + (running ? dt * speed : 0));
  }, true);

  const canvasRef = useRef(null);
  const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;

  // Resize canvas to container size
  const containerRef = useRef(null);
  const [size, setSize] = useState({ w: 900, h: 520 });
  useEffect(() => {
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const cr = entry.contentRect;
        setSize({ w: Math.max(600, cr.width), h: Math.max(360, cr.height) });
      }
    });
    if (containerRef.current) ro.observe(containerRef.current);
    return () => ro.disconnect();
  }, []);

  // Helper: seeded pseudo-random for consistent dot vertical positions per index
  const randFor = (seed) => {
    let x = Math.sin(seed + 1) * 10000;
    return x - Math.floor(x);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    // Polyfill roundRect for Chrome versions that lack it
    if (!ctx.roundRect) {
      ctx.roundRect = function (x, y, w, h, r = 0) {
        const rr = typeof r === 'number' ? { tl: r, tr: r, br: r, bl: r } : (r || { tl: 0, tr: 0, br: 0, bl: 0 });
        this.beginPath();
        this.moveTo(x + rr.tl, y);
        this.lineTo(x + w - rr.tr, y);
        this.quadraticCurveTo(x + w, y, x + w, y + rr.tr);
        this.lineTo(x + w, y + h - rr.br);
        this.quadraticCurveTo(x + w, y + h, x + w - rr.br, y + h);
        this.lineTo(x + rr.bl, y + h);
        this.quadraticCurveTo(x, y + h, x, y + h - rr.bl);
        this.lineTo(x, y + rr.tl);
        this.quadraticCurveTo(x, y, x + rr.tl, y);
        this.closePath();
        return this;
      };
    }
    const width = size.w * dpr;
    const height = size.h * dpr;

    canvas.width = width;
    canvas.height = height;
    canvas.style.width = `${size.w}px`;
    canvas.style.height = `${size.h}px`;

    // Styling
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size.w, size.h);

    // Draw lanes (per-lane local axes)
    const laneGap = 16;
    const laneHeight = Math.max(28, (size.h - 80 - laneGap * (lanes.length - 1)) / lanes.length);
    const leftPad = 90; // extra room for labels
    const rightPad = 24;
    const topPad = 32;

    lanes.forEach((lane, i) => {
      const y = topPad + i * (laneHeight + laneGap);

      // lane label
      ctx.fillStyle = "#111827";
      ctx.font = "13px ui-sans-serif, system-ui";
      ctx.textAlign = "right";
      ctx.fillText(lane.name, leftPad - 10, y + laneHeight * 0.65);

      // lane background
      const laneW = size.w - leftPad - rightPad;
      ctx.fillStyle = "#f8fafc";
      ctx.strokeStyle = "#e5e7eb";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(leftPad, y, laneW, laneHeight, 10);
      ctx.fill();
      ctx.stroke();

      const { tdoubling, timport } = lane;
      const scale = tdoubling > 0 ? (pxPerDivision / tdoubling) : 0; // pixels per minute for THIS lane

      // filled rectangle up to current time (mapped by local scale)
      const w = Math.min(laneW, Math.max(0, simMin * scale));
      ctx.fillStyle = "#e0e7ff"; // indigo-100
      ctx.beginPath();
      ctx.roundRect(leftPad, y, w, laneHeight, 10);
      ctx.fill();

      // division boundaries: every pxPerDivision
      if (tdoubling > 0) {
        const divisions = Math.floor(simMin / tdoubling);
        ctx.strokeStyle = "#6366f1"; // indigo-500
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        for (let k = 1; k <= divisions; k++) {
          const x = leftPad + k * pxPerDivision;
          if (x <= leftPad + laneW - 1) {
            ctx.moveTo(x, y);
            ctx.lineTo(x, y + laneHeight);
          }
        }
        ctx.stroke();
        ctx.setLineDash([]);

        // per-lane mini tick marks within each division (optional light grid)
        ctx.strokeStyle = "#e5e7eb";
        ctx.lineWidth = 1;
        ctx.beginPath();
        const ticksPerDiv = 5;
        for (let x = leftPad; x <= leftPad + laneW; x += pxPerDivision / ticksPerDiv) {
          ctx.moveTo(x, y);
          ctx.lineTo(x, y + laneHeight);
        }
        ctx.stroke();
      }

      // particles at multiples of timport
      if (timport > 0 && tdoubling > 0) {
        ctx.fillStyle = "#0ea5e9"; // sky-500
        let idx = 0;
        for (let t = timport; t <= simMin; t += timport) {
          const x = leftPad + t * scale; // (t/tdoubling)*pxPerDivision
          if (x > leftPad + 4 && x < leftPad + laneW - 4) {
            const r = 3;
            const padding = 6;
            const ry = y + padding + randFor(i * 1000 + idx) * (laneHeight - padding * 2);
            ctx.beginPath();
            ctx.arc(x, ry, r, 0, Math.PI * 2);
            ctx.fill();
          }
          idx++;
        }
      }

      // per-lane NOW line
      const nowX = leftPad + simMin * scale;
      ctx.strokeStyle = "#111827";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(nowX, y);
      ctx.lineTo(nowX, y + laneHeight);
      ctx.stroke();

      // per-lane local axis labels (division indices)
      ctx.fillStyle = "#6b7280";
      ctx.font = "11px ui-sans-serif, system-ui";
      ctx.textAlign = "center";
      const maxDivLabels = Math.min(Math.floor(laneW / pxPerDivision), 50);
      for (let k = 0; k <= maxDivLabels; k++) {
        const x = leftPad + k * pxPerDivision;
        ctx.fillText(`${k}×td`, x, y - 6);
      }
    });
  }, [simMin, pxPerDivision, lanes, size.w, size.h, dpr]);

  const updateLane = (idx, key, value) => {
    setLanes((prev) => prev.map((l, i) => (i === idx ? { ...l, [key]: value } : l)));
  };

  const reset = () => {
    setSimMin(0);
  };

  return (
    <div className="min-h-dvh w-full bg-white text-zinc-900 p-4 md:p-6">
      <div className="mx-auto max-w-6xl space-y-4">
        <header className="flex flex-col md:flex-row md:items-end md:justify-between gap-3">
          <div>
            <h1 className="text-2xl md:text-3xl font-bold">1D Cell Growth Simulator</h1>
            <p className="text-sm text-zinc-600">4 lanes; per-lane axis normalized so each doubling interval has fixed pixel length.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              className="rounded-xl border px-3 py-2 text-sm hover:bg-zinc-50"
              onClick={() => setRunning((r) => !r)}
            >
              {running ? "Pause" : "Play"}
            </button>
            <button className="rounded-xl border px-3 py-2 text-sm hover:bg-zinc-50" onClick={reset}>Reset</button>
            <label className="text-sm ml-2">Speed (min/s)
              <input
                type="number"
                step="0.1"
                min={0}
                value={speed}
                onChange={(e) => setSpeed(parseFloat(e.target.value) || 0)}
                className="ml-2 w-20 rounded-lg border px-2 py-1"
              />
            </label>
            <label className="text-sm ml-2">Division width (px/td)
              <input
                type="number"
                step={5}
                min={20}
                value={pxPerDivision}
                onChange={(e) => setPxPerDivision(Math.max(10, parseFloat(e.target.value) || 10))}
                className="ml-2 w-28 rounded-lg border px-2 py-1"
              />
            </label>
          </div>
        </header>

        {/* Lane controls */}
        <div className="overflow-auto rounded-2xl border">
          <table className="min-w-full text-sm">
            <thead className="bg-zinc-50">
              <tr>
                <th className="px-3 py-2 text-left">Lane</th>
                <th className="px-3 py-2 text-left">tdoubling (min)</th>
                <th className="px-3 py-2 text-left">timport (min)</th>
              </tr>
            </thead>
            <tbody>
              {lanes.map((lane, i) => (
                <tr key={i} className="border-t">
                  <td className="px-3 py-2">{lane.name}</td>
                  <td className="px-3 py-2">
                    <input
                      type="number"
                      min={0.001}
                      step={0.1}
                      value={lane.tdoubling}
                      onChange={(e) => updateLane(i, "tdoubling", Math.max(0.0001, parseFloat(e.target.value) || 0.0001))}
                      className="w-28 rounded-lg border px-2 py-1"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <input
                      type="number"
                      min={0.001}
                      step={0.05}
                      value={lane.timport}
                      onChange={(e) => updateLane(i, "timport", Math.max(0.0001, parseFloat(e.target.value) || 0.0001))}
                      className="w-28 rounded-lg border px-2 py-1"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Canvas */}
        <div ref={containerRef} className="rounded-2xl border bg-white h-[520px] md:h-[560px] overflow-hidden">
          <canvas ref={canvasRef} className="w-full h-full block" />
        </div>

        <footer className="text-xs text-zinc-500">Each lane re-scales time so that one doubling interval spans a fixed pixel width. Boundaries (dashed) are spaced equally; particles (blue) appear at multiples of timport mapped to this local axis.</footer>
      </div>
    </div>
  );
}
