# LERP Polyline Tool

An interactive 2D tool built with React and the HTML5 Canvas API. Draw two polylines on a grid, then use a slider or animation toggle to smoothly morph one into the other using linear interpolation.

**Live demo:** https://hci-cg-2026-lerp-polyline-tool.vercel.app

---

## How to Use

1. **Left-click** to place points for Polyline A
2. **Right-click** or Press `Space` to finish Polyline A (minimum 2 points)
3. **Left-click** to place points for Polyline B
4. **Right-click** or Press `Space` to finish Polyline B
5. **Press A or click Animate** to toggle the animation
6. **Drag the slider** to manually control interpolation

`Z` to undo · `R` to reset

---

## What it Does

Each vertex of Polyline A is paired with the matching vertex in Polyline B by index, then interpolated using:

```
result = A + (B − A) × t
```

When `t = 0` the result is Polyline A. When `t = 1` it is Polyline B. Anything in between is a smooth blend of the two shapes. The animation steps through `n = 120` frames, where each frame maps to `t = frame / n`.

---

## Run Locally

```bash
npm install
npm run dev
```

---
*Lab 8 · CS-555 HCI & CG · UBIT · React + Canvas API · No external drawing libraries*

