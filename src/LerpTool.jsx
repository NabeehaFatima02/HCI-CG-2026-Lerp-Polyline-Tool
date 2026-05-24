import { useEffect, useRef, useCallback, useState } from "react";

// ─────────────────────────────────────────────────────────────
//  Constants
// ─────────────────────────────────────────────────────────────
const COLOR_A    = "#4fc3f7";
const COLOR_B    = "#ffb74d";
const COLOR_LERP = "#a5d6a7";
const DOT_R      = 4;
const LINE_W     = 2;
const BG         = "#0d1b2a";
const GRID_CELL  = 40;       // px per grid square

const N_STEPS    = 120;      // number of animation frames from t=0 to t=1
                              // higher = slower, lower = faster

// ─────────────────────────────────────────────────────────────
//  Pure helpers
// ─────────────────────────────────────────────────────────────

/** Snap a canvas px coordinate to the nearest grid intersection */
function snapToGrid(px, py) {
  return {
    x: Math.round(px / GRID_CELL) * GRID_CELL,
    y: Math.round(py / GRID_CELL) * GRID_CELL,
  };
}

/** Convert canvas px to integer grid coordinates */
function toGrid(px, py) {
  return {
    x: Math.round(px / GRID_CELL),
    y: Math.round(py / GRID_CELL),
  };
}

/**
 * Lerp(A, B, n, t)
 *
 * Interpolates between two polylines vertex-by-vertex.
 *   A — source polyline (array of {x, y})
 *   B — target polyline (array of {x, y})
 *   n — total number of animation steps (controls granularity)
 *   t — current interpolation value in [0, 1]
 *
 * The n parameter maps the discrete frame index onto the
 * continuous [0,1] range: frame k corresponds to t = k / n.
 * Passing t directly lets both the animation loop and the
 * manual slider use the same function.
 */
function lerpPolyline(A, B, n, t) {
  const clampedT = Math.min(1, Math.max(0, t));
  const len = Math.min(A.length, B.length);
  const out = [];
  for (let i = 0; i < len; i++) {
    out.push({
      x: A[i].x + (B[i].x - A[i].x) * clampedT,
      y: A[i].y + (B[i].y - A[i].y) * clampedT,
    });
  }
  return out;
}

// ─────────────────────────────────────────────────────────────
//  Canvas draw helpers
// ─────────────────────────────────────────────────────────────

function drawGrid(ctx, W, H) {
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);

  // minor grid lines
  ctx.strokeStyle = "rgba(255,255,255,0.045)";
  ctx.lineWidth   = 0.5;
  for (let x = 0; x <= W; x += GRID_CELL) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
  }
  for (let y = 0; y <= H; y += GRID_CELL) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
  }

  // axis lines
  ctx.strokeStyle = "rgba(255,255,255,0.14)";
  ctx.lineWidth   = 1;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(W, 0); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, H); ctx.stroke();

  // tick labels every 2 cells
  ctx.fillStyle    = "rgba(255,255,255,0.18)";
  ctx.font         = "9px monospace";
  ctx.textAlign    = "center";
  ctx.textBaseline = "top";
  for (let x = GRID_CELL * 2; x <= W; x += GRID_CELL * 2) {
    ctx.fillText(String(x / GRID_CELL), x, 3);
  }
  ctx.textAlign    = "right";
  ctx.textBaseline = "middle";
  for (let y = GRID_CELL * 2; y <= H; y += GRID_CELL * 2) {
    ctx.fillText(String(y / GRID_CELL), 18, y);
  }
}

function drawPolyline(ctx, pts, color) {
  if (!pts.length) return;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth   = LINE_W;
  ctx.lineCap     = "round";
  ctx.lineJoin    = "round";

  if (pts.length > 1) {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
  }

  ctx.font         = "bold 10px monospace";
  ctx.textAlign    = "left";
  ctx.textBaseline = "bottom";

  pts.forEach((p) => {
    // vertex dot
    ctx.beginPath();
    ctx.arc(p.x, p.y, DOT_R, 0, Math.PI * 2);
    ctx.fillStyle   = color;
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth   = 1;
    ctx.stroke();

    // coordinate label
    const g   = toGrid(p.x, p.y);
    const lbl = `(${g.x},${g.y})`;
    const lx  = p.x + 8;
    const ly  = p.y - 8;
    const tw  = ctx.measureText(lbl).width;

    ctx.fillStyle = "rgba(13,27,42,0.82)";
    ctx.beginPath();
    ctx.roundRect(lx - 3, ly - 13, tw + 8, 15, 3);
    ctx.fill();

    ctx.fillStyle = color;
    ctx.fillText(lbl, lx, ly);
  });

  ctx.restore();
}

// ─────────────────────────────────────────────────────────────
//  Phase metadata
// ─────────────────────────────────────────────────────────────
const PHASE_META = {
  A: {
    label:   "Polyline A",
    hint:    "Left-click to place points · Right-click or Space to finish",
    badgeBg: "#1565c0", badgeFg: "#e3f2fd",
  },
  B: {
    label:   "Polyline B",
    hint:    "Left-click to place points · Right-click or Space to finish",
    badgeBg: "#e65100", badgeFg: "#fff3e0",
  },
  lerp: {
    label:   "LERP ready",
    hint:    "Use the slider or press A to animate",
    badgeBg: "#2e7d32", badgeFg: "#e8f5e9",
  },
  animating: {
    label:   "Animating",
    hint:    "Press A or click Stop to pause",
    badgeBg: "#6a1b9a", badgeFg: "#f3e5f5",
  },
};

// ─────────────────────────────────────────────────────────────
//  Coordinate panel
// ─────────────────────────────────────────────────────────────
function CoordPanel({ title, color, pts }) {
  return (
    <div style={s.cpBox}>
      <div style={{ ...s.cpTitle, color }}>{title}</div>
      <div style={s.cpPts}>
        {pts.length
          ? pts.map((p, i) => {
              const g = toGrid(p.x, p.y);
              return (
                <div key={i} style={{ display: "flex", gap: "6px" }}>
                  <span style={{ color, fontWeight: 500 }}>P{i}</span>
                  <span style={{ color: "#94a3b8" }}>({g.x}, {g.y})</span>
                </div>
              );
            })
          : <span style={{ color: "#475569" }}>—</span>
        }
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
//  Main component
// ─────────────────────────────────────────────────────────────
export default function LerpTool() {
  const canvasRef = useRef(null);

  // polyline data in refs — always current inside draw / RAF
  const polyARef    = useRef([]);
  const polyBRef    = useRef([]);
  const phaseRef    = useRef("A");   // "A" | "B" | "lerp" | "animating"
  const tValRef     = useRef(0);
  const frameRef    = useRef(0);     // current frame index 0..N_STEPS
  const dirRef      = useRef(1);     // +1 = forward, -1 = reverse
  const rafRef      = useRef(null);  // requestAnimationFrame handle

  // React state — drives UI re-renders only
  const [phase,   setPhase]   = useState("A");
  const [tSlider, setTSlider] = useState(0);
  const [ptsA,    setPtsA]    = useState([]);
  const [ptsB,    setPtsB]    = useState([]);
  const [ptsL,    setPtsL]    = useState([]);

  // ── draw ────────────────────────────────────────────────────
  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const W = canvas.width, H = canvas.height;

    drawGrid(ctx, W, H);
    drawPolyline(ctx, polyARef.current, COLOR_A);

    if (phaseRef.current === "B" ||
        phaseRef.current === "lerp" ||
        phaseRef.current === "animating") {
      drawPolyline(ctx, polyBRef.current, COLOR_B);
    }

    let lp = [];
    if (
      (phaseRef.current === "lerp" || phaseRef.current === "animating") &&
      polyARef.current.length > 0 &&
      polyBRef.current.length > 0
    ) {
      lp = lerpPolyline(polyARef.current, polyBRef.current, N_STEPS, tValRef.current);
      drawPolyline(ctx, lp, COLOR_LERP);
    }

    // sync coord panels
    setPtsA([...polyARef.current]);
    setPtsB(
      phaseRef.current === "B" ||
      phaseRef.current === "lerp" ||
      phaseRef.current === "animating"
        ? [...polyBRef.current]
        : []
    );
    setPtsL(lp);
  }, []);

  // ── animation loop ──────────────────────────────────────────
  const animate = useCallback(() => {
    // advance frame
    frameRef.current += dirRef.current;

    // bounce at ends
    if (frameRef.current >= N_STEPS) {
      frameRef.current = N_STEPS;
      dirRef.current   = -1;
    } else if (frameRef.current <= 0) {
      frameRef.current = 0;
      dirRef.current   = 1;
    }

    // t = frame / n  ← this is where n maps to t
    tValRef.current = frameRef.current / N_STEPS;

    // sync slider UI
    setTSlider(Math.round(tValRef.current * 100));

    draw();

    rafRef.current = requestAnimationFrame(animate);
  }, [draw]);

  // ── start / stop animation ──────────────────────────────────
  const startAnimation = useCallback(() => {
    if (phaseRef.current !== "lerp" && phaseRef.current !== "animating") return;
    if (rafRef.current) return; // already running
    phaseRef.current = "animating";
    setPhase("animating");
    rafRef.current = requestAnimationFrame(animate);
  }, [animate]);

  const stopAnimation = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (phaseRef.current === "animating") {
      phaseRef.current = "lerp";
      setPhase("lerp");
    }
  }, []);

  const toggleAnimation = useCallback(() => {
    if (rafRef.current) stopAnimation();
    else                startAnimation();
  }, [startAnimation, stopAnimation]);

  // ── resize ───────────────────────────────────────────────────
  useEffect(() => {
    function resize() {
      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.width  = canvas.parentElement.clientWidth;
      canvas.height = Math.round(canvas.width * 0.56);
      draw();
    }
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, [draw]);

  // ── cleanup RAF on unmount ───────────────────────────────────
  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  // ── pointer helpers ──────────────────────────────────────────
  function getPos(e) {
    const rect = canvasRef.current.getBoundingClientRect();
    const src  = e.touches ? e.touches[0] : e;
    return snapToGrid(src.clientX - rect.left, src.clientY - rect.top);
  }

  function addPoint(e) {
    if (phaseRef.current === "lerp" || phaseRef.current === "animating") return;
    const p = getPos(e);
    if (phaseRef.current === "A") polyARef.current = [...polyARef.current, p];
    else                          polyBRef.current = [...polyBRef.current, p];
    draw();
  }

  function finishPhase() {
    const cur = phaseRef.current === "A" ? polyARef.current : polyBRef.current;
    if (cur.length < 2) return;
    const next = phaseRef.current === "A" ? "B" : "lerp";
    phaseRef.current = next;
    setPhase(next);
    draw();
  }

  function undo() {
    if (phaseRef.current === "A" && polyARef.current.length > 0)
      polyARef.current = polyARef.current.slice(0, -1);
    else if (phaseRef.current === "B" && polyBRef.current.length > 0)
      polyBRef.current = polyBRef.current.slice(0, -1);
    draw();
  }

  function reset() {
    stopAnimation();
    polyARef.current  = [];
    polyBRef.current  = [];
    phaseRef.current  = "A";
    tValRef.current   = 0;
    frameRef.current  = 0;
    dirRef.current    = 1;
    setPhase("A");
    setTSlider(0);
    draw();
  }

  function handleSlider(e) {
    stopAnimation();
    const v = parseInt(e.target.value);
    tValRef.current  = v / 100;
    frameRef.current = Math.round((v / 100) * N_STEPS);
    setTSlider(v);
    draw();
  }

  // ── keyboard shortcuts ───────────────────────────────────────
  useEffect(() => {
    function onKey(e) {
      if (e.code === "Space") { e.preventDefault(); finishPhase(); }
      if (e.code === "KeyA")  toggleAnimation();
      if (e.code === "KeyZ")  undo();
      if (e.code === "KeyR")  reset();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const meta      = PHASE_META[phase];
  const sliderOn  = phase === "lerp" || phase === "animating";
  const canAnimate= phase === "lerp" || phase === "animating";
  const isPlaying = phase === "animating";

  return (
    <div style={s.wrap}>

      {/* ── toolbar ── */}
      <div style={s.toolbar}>
        <span style={{ ...s.badge, background: meta.badgeBg, color: meta.badgeFg }}>
          {meta.label}
        </span>
        <span style={s.hint}>{meta.hint}</span>

        {/* animate / stop button — only shown when lerp is ready */}
        <button
          style={{
            ...s.btn,
            ...(isPlaying ? s.btnActive : {}),
            opacity: canAnimate ? 1 : 0.35,
            pointerEvents: canAnimate ? "auto" : "none",
          }}
          onClick={toggleAnimation}
          aria-label={isPlaying ? "Stop animation" : "Start animation"}
        >
          {isPlaying ? "⏹ Stop" : "▶ Animate"}
        </button>

        <button style={s.btn} onClick={undo}  aria-label="Undo last point">↩ Undo</button>
        <button style={{ ...s.btn, ...s.btnDanger }} onClick={reset} aria-label="Reset">↺ Reset</button>
      </div>

      {/* ── canvas ── */}
      <canvas
        ref={canvasRef}
        style={s.canvas}
        onClick={addPoint}
        onContextMenu={(e) => { e.preventDefault(); finishPhase(); }}
        onTouchStart={(e) => { e.preventDefault(); addPoint(e); }}
        aria-label="Drawing canvas"
      />

      {/* ── slider ── */}
      <div style={{
        ...s.sliderRow,
        opacity: sliderOn ? 1 : 0.35,
        pointerEvents: sliderOn ? "auto" : "none",
      }}>
        <span style={s.sliderLabel}>t</span>
        <input
          type="range" min={0} max={100} step={1}
          value={tSlider}
          onChange={handleSlider}
          style={{ flex: 1, accentColor: COLOR_LERP }}
          aria-label="Interpolation t value 0 to 1"
        />
        <span style={s.tVal}>{(tSlider / 100).toFixed(2)}</span>
      </div>

      {/* ── coordinate panels ── */}
      <div style={s.coordsGrid}>
        <CoordPanel title="Polyline A"   color={COLOR_A}    pts={ptsA} />
        <CoordPanel title="Polyline B"   color={COLOR_B}    pts={ptsB} />
        <CoordPanel title="Lerp(A,B,t)"  color={COLOR_LERP} pts={ptsL} />
      </div>

      {/* ── legend ── */}
      <div style={s.legend}>
        {[
          [COLOR_A,    "Polyline A"],
          [COLOR_B,    "Polyline B"],
          [COLOR_LERP, "Lerp(A, B, t)"],
        ].map(([color, label]) => (
          <div key={label} style={s.legendItem}>
            <span style={{ ...s.legendDot, background: color }} />
            <span style={s.legendLabel}>{label}</span>
          </div>
        ))}
        <span style={s.keys}>A = animate · Space = finish · Z = undo · R = reset</span>
      </div>

    </div>
  );
}

// ─────────────────────────────────────────────────────────────
//  Styles
// ─────────────────────────────────────────────────────────────
const s = {
  wrap: {
    display: "flex", flexDirection: "column", gap: "10px",
    fontFamily: "Arial, sans-serif", padding: "20px",
    background: "#0f172a", minHeight: "100vh",
  },
  toolbar: {
    display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap",
    padding: "8px 12px", background: "#1e293b",
    borderRadius: "6px", border: "0.5px solid #334155",
  },
  badge: {
    fontSize: "12px", fontWeight: 500,
    padding: "3px 10px", borderRadius: "4px", whiteSpace: "nowrap",
  },
  hint:      { fontSize: "13px", color: "#94a3b8", flex: 1 },
  btn: {
    fontSize: "13px", padding: "5px 12px", cursor: "pointer",
    background: "transparent", border: "0.5px solid #475569",
    borderRadius: "6px", color: "#e2e8f0",
  },
  btnActive: {
    background: "#3b0764", borderColor: "#a855f7", color: "#e9d5ff",
  },
  btnDanger: { borderColor: "#ef4444", color: "#fca5a5" },
  canvas: {
    width: "100%", display: "block",
    cursor: "crosshair", borderRadius: "6px",
    border: "0.5px solid #1e3a5f",
  },
  sliderRow: {
    display: "flex", alignItems: "center", gap: "12px",
    padding: "8px 12px", background: "#1e293b",
    borderRadius: "6px", border: "0.5px solid #334155",
    transition: "opacity .2s",
  },
  sliderLabel: { fontSize: "13px", color: "#94a3b8", fontStyle: "italic" },
  tVal: {
    fontSize: "14px", fontWeight: 500,
    color: "#e2e8f0", minWidth: "36px", textAlign: "right",
  },
  coordsGrid: {
    display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: "8px",
  },
  cpBox: {
    background: "#1e293b", border: "0.5px solid #334155",
    borderRadius: "6px", padding: "8px 10px", minHeight: "52px",
  },
  cpTitle:   { fontSize: "11px", fontWeight: 500, marginBottom: "4px" },
  cpPts: {
    fontSize: "11px", color: "#94a3b8",
    fontFamily: "monospace", lineHeight: 1.7,
  },
  legend: {
    display: "flex", alignItems: "center",
    gap: "18px", flexWrap: "wrap", padding: "0 4px",
  },
  legendItem: { display: "flex", alignItems: "center", gap: "6px" },
  legendDot:  { width: "10px", height: "10px", borderRadius: "50%", flexShrink: 0 },
  legendLabel:{ fontSize: "12px", color: "#64748b" },
  keys:       { fontSize: "11px", color: "#334155", marginLeft: "auto" },
};