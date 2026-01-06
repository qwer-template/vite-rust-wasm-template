import { useEffect, useRef, useState, useCallback } from "react";
import { useWasm, type WasmModule, type ParticleSystem, type NBodySimulation } from "@/hooks/useWasm";

function hslToRgb(h: number, s: number, l: number): string {
  return `hsl(${h}, ${s}%, ${l}%)`;
}

// ============== JS 版本 N-body ==============
class JSNBodySimulation {
  private positions: Float32Array;
  private velocities: Float32Array;
  private masses: Float32Array;
  private count: number;

  constructor(count: number, width: number, height: number) {
    this.count = count;
    this.positions = new Float32Array(count * 2);
    this.velocities = new Float32Array(count * 2);
    this.masses = new Float32Array(count);

    this.positions[0] = width / 2;
    this.positions[1] = height / 2;
    this.velocities[0] = 0;
    this.velocities[1] = 0;
    this.masses[0] = 1000;

    for (let i = 1; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      const radius = 80 + (i * 3) % 250;
      this.positions[i * 2] = width / 2 + Math.cos(angle) * radius;
      this.positions[i * 2 + 1] = height / 2 + Math.sin(angle) * radius;
      const orbitalSpeed = Math.sqrt(1000 / radius) * 1.5;
      this.velocities[i * 2] = -Math.sin(angle) * orbitalSpeed;
      this.velocities[i * 2 + 1] = Math.cos(angle) * orbitalSpeed;
      this.masses[i] = 1 + (i % 5);
    }
  }

  update(dt: number): Float32Array {
    const g = 50;
    const softening = 10;

    for (let i = 0; i < this.count; i++) {
      let ax = 0, ay = 0;
      const ix = i * 2;
      const px = this.positions[ix];
      const py = this.positions[ix + 1];

      for (let j = 0; j < this.count; j++) {
        if (i === j) continue;
        const jx = j * 2;
        const dx = this.positions[jx] - px;
        const dy = this.positions[jx + 1] - py;
        const distSq = dx * dx + dy * dy + softening * softening;
        const dist = Math.sqrt(distSq);
        const force = g * this.masses[j] / distSq;
        ax += force * dx / dist;
        ay += force * dy / dist;
      }

      this.velocities[ix] += ax * dt;
      this.velocities[ix + 1] += ay * dt;
    }

    for (let i = 0; i < this.count; i++) {
      const ix = i * 2;
      this.positions[ix] += this.velocities[ix] * dt;
      this.positions[ix + 1] += this.velocities[ix + 1] * dt;
    }

    const result = new Float32Array(this.count * 3);
    for (let i = 0; i < this.count; i++) {
      result[i * 3] = this.positions[i * 2];
      result[i * 3 + 1] = this.positions[i * 2 + 1];
      result[i * 3 + 2] = this.masses[i];
    }
    return result;
  }

  free() {}
}

// ============== 单个画布渲染器 ==============
function NBodyCanvas({
  engine,
  wasm,
  bodyCount,
  width,
  height,
  onStats,
}: {
  engine: "wasm" | "js";
  wasm: WasmModule;
  bodyCount: number;
  width: number;
  height: number;
  onStats: (fps: number, updateTime: number) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const simRef = useRef<NBodySimulation | JSNBodySimulation | null>(null);
  const trailsRef = useRef<Array<Array<{ x: number; y: number }>>>([]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    simRef.current = engine === "wasm"
      ? new wasm.NBodySimulation(bodyCount, width, height)
      : new JSNBodySimulation(bodyCount, width, height);
    trailsRef.current = Array.from({ length: bodyCount }, () => []);

    let lastTime = performance.now();
    let frameCount = 0;
    let lastFpsUpdate = lastTime;
    let animationId: number;

    const render = () => {
      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 0.033);
      lastTime = now;

      frameCount++;
      if (now - lastFpsUpdate > 500) {
        const fps = Math.round(frameCount / ((now - lastFpsUpdate) / 1000));
        frameCount = 0;
        lastFpsUpdate = now;
        // 获取最近的 updateTime
        const updateStart = performance.now();
        const testData = simRef.current!.update(0.001);
        const updateTime = performance.now() - updateStart;
        onStats(fps, updateTime);
      }

      const updateStart = performance.now();
      const data = simRef.current!.update(dt);

      ctx.fillStyle = "#0a0a10";
      ctx.fillRect(0, 0, width, height);

      const count = data.length / 3;
      for (let i = 0; i < count; i++) {
        const x = data[i * 3];
        const y = data[i * 3 + 1];
        const mass = data[i * 3 + 2];

        if (trailsRef.current[i]) {
          trailsRef.current[i].push({ x, y });
          if (trailsRef.current[i].length > 20) trailsRef.current[i].shift();

          if (trailsRef.current[i].length > 1 && i > 0) {
            ctx.beginPath();
            ctx.moveTo(trailsRef.current[i][0].x, trailsRef.current[i][0].y);
            for (let j = 1; j < trailsRef.current[i].length; j++) {
              ctx.lineTo(trailsRef.current[i][j].x, trailsRef.current[i][j].y);
            }
            ctx.strokeStyle = `hsla(${(i / count) * 360}, 70%, 60%, 0.25)`;
            ctx.lineWidth = 1;
            ctx.stroke();
          }
        }

        const radius = i === 0 ? 5 : Math.max(1.5, Math.sqrt(mass) * 0.7);
        const hue = i === 0 ? 45 : (i / count) * 360;

        ctx.fillStyle = `hsl(${hue}, 80%, 65%)`;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
      }

      animationId = requestAnimationFrame(render);
    };

    render();
    return () => { cancelAnimationFrame(animationId); simRef.current?.free(); };
  }, [engine, wasm, bodyCount, width, height, onStats]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      className="w-full rounded-lg"
    />
  );
}

// ============== 主演示组件 ==============
function NBodyComparison({ wasm }: { wasm: WasmModule }) {
  const [bodyCount, setBodyCount] = useState(500);
  const [minCount, setMinCount] = useState(100);
  const [maxCount, setMaxCount] = useState(1500);
  const [wasmStats, setWasmStats] = useState({ fps: 0, updateTime: 0 });
  const [jsStats, setJsStats] = useState({ fps: 0, updateTime: 0 });
  const [editingMin, setEditingMin] = useState(false);
  const [editingMax, setEditingMax] = useState(false);

  const handleWasmStats = useCallback((fps: number, updateTime: number) => {
    setWasmStats({ fps, updateTime });
  }, []);

  const handleJsStats = useCallback((fps: number, updateTime: number) => {
    setJsStats({ fps, updateTime });
  }, []);

  const calculations = bodyCount * (bodyCount - 1);
  const speedup = jsStats.updateTime > 0 && wasmStats.updateTime > 0
    ? (jsStats.updateTime / wasmStats.updateTime).toFixed(1)
    : "—";

  return (
    <div className="space-y-6">
      {/* 控制栏 */}
      <div className="bg-white rounded-xl p-4 shadow-sm border border-gray-100">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h2 className="text-lg font-bold text-gray-900">N-Body Gravity Simulation</h2>
            <p className="text-sm text-gray-500">
              {bodyCount} bodies · {calculations.toLocaleString()} force calculations per frame
            </p>
          </div>
          <div className="text-right">
            <div className="text-2xl font-bold text-emerald-600">{speedup}x</div>
            <div className="text-xs text-gray-500">WASM speedup</div>
          </div>
        </div>

        {/* 滑块 */}
        <div className="flex items-center gap-3">
          {editingMin ? (
            <input
              type="number"
              value={minCount}
              onChange={(e) => setMinCount(Math.max(10, parseInt(e.target.value) || 10))}
              onBlur={() => setEditingMin(false)}
              onKeyDown={(e) => e.key === "Enter" && setEditingMin(false)}
              className="w-16 px-2 py-1 text-sm border rounded"
              autoFocus
            />
          ) : (
            <button
              onClick={() => setEditingMin(true)}
              className="text-sm text-gray-500 hover:text-gray-900 min-w-[3rem]"
            >
              {minCount}
            </button>
          )}

          <input
            type="range"
            min={minCount}
            max={maxCount}
            value={bodyCount}
            onChange={(e) => setBodyCount(parseInt(e.target.value))}
            className="flex-1 h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-violet-600"
          />

          {editingMax ? (
            <input
              type="number"
              value={maxCount}
              onChange={(e) => setMaxCount(Math.max(minCount + 100, parseInt(e.target.value) || 1000))}
              onBlur={() => setEditingMax(false)}
              onKeyDown={(e) => e.key === "Enter" && setEditingMax(false)}
              className="w-16 px-2 py-1 text-sm border rounded"
              autoFocus
            />
          ) : (
            <button
              onClick={() => setEditingMax(true)}
              className="text-sm text-gray-500 hover:text-gray-900 min-w-[3rem]"
            >
              {maxCount}
            </button>
          )}
        </div>
      </div>

      {/* 左右对比 */}
      <div className="grid grid-cols-2 gap-4">
        {/* WASM */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded-full bg-emerald-500" />
              <span className="font-semibold text-gray-900">Rust WASM</span>
            </div>
            <div className="text-sm">
              <span className="text-emerald-600 font-mono font-medium">{wasmStats.updateTime.toFixed(2)}ms</span>
              <span className="text-gray-400 ml-2">{wasmStats.fps} FPS</span>
            </div>
          </div>
          <div className="bg-[#0a0a10] rounded-xl overflow-hidden">
            <NBodyCanvas
              engine="wasm"
              wasm={wasm}
              bodyCount={bodyCount}
              width={500}
              height={350}
              onStats={handleWasmStats}
            />
          </div>
        </div>

        {/* JS */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded-full bg-amber-500" />
              <span className="font-semibold text-gray-900">JavaScript</span>
            </div>
            <div className="text-sm">
              <span className="text-amber-600 font-mono font-medium">{jsStats.updateTime.toFixed(2)}ms</span>
              <span className="text-gray-400 ml-2">{jsStats.fps} FPS</span>
            </div>
          </div>
          <div className="bg-[#0a0a10] rounded-xl overflow-hidden">
            <NBodyCanvas
              engine="js"
              wasm={wasm}
              bodyCount={bodyCount}
              width={500}
              height={350}
              onStats={handleJsStats}
            />
          </div>
        </div>
      </div>

      {/* 性能对比条 */}
      <div className="bg-white rounded-xl p-4 shadow-sm border border-gray-100">
        <div className="text-sm text-gray-600 mb-2">Update Time Comparison</div>
        <div className="space-y-2">
          <div className="flex items-center gap-3">
            <span className="w-16 text-xs text-gray-500">WASM</span>
            <div className="flex-1 h-4 bg-gray-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-500 transition-all duration-300 flex items-center justify-end pr-2"
                style={{ width: `${Math.min(100, (wasmStats.updateTime / Math.max(wasmStats.updateTime, jsStats.updateTime)) * 100)}%` }}
              >
                <span className="text-[10px] text-white font-medium">{wasmStats.updateTime.toFixed(1)}ms</span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="w-16 text-xs text-gray-500">JS</span>
            <div className="flex-1 h-4 bg-gray-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-amber-500 transition-all duration-300 flex items-center justify-end pr-2"
                style={{ width: `${Math.min(100, (jsStats.updateTime / Math.max(wasmStats.updateTime, jsStats.updateTime)) * 100)}%` }}
              >
                <span className="text-[10px] text-white font-medium">{jsStats.updateTime.toFixed(1)}ms</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============== App ==============
export function App() {
  const { wasm, loading, error } = useWasm();

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="w-8 h-8 border-3 border-violet-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-gray-500 text-sm">Loading WASM...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-red-500 bg-white p-6 rounded-xl shadow-sm">
          <p className="font-semibold">Failed to load WASM</p>
          <p className="text-sm opacity-70">{error.message}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-100 py-8 px-4">
      <div className="max-w-5xl mx-auto">
        <header className="text-center mb-6">
          <h1 className="text-2xl font-bold text-gray-900 mb-1">Rust WASM vs JavaScript</h1>
          <p className="text-gray-500 text-sm">O(n²) N-Body gravity simulation · Real-time comparison</p>
        </header>

        {wasm && <NBodyComparison wasm={wasm} />}

        <footer className="mt-6 text-center text-gray-400 text-xs">
          Click min/max values to edit · Built with Vite + React + wasm-bindgen
        </footer>
      </div>
    </div>
  );
}

export default App;
