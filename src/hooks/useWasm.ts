import { useState, useEffect } from "react"

export interface ParticleSystem {
  update(mouseX: number, mouseY: number, mouseActive: boolean, dt: number): Float32Array
  particle_count(): number
  free(): void
}

export interface NBodySimulation {
  update(dt: number): Float32Array
  body_count(): number
  free(): void
}

export interface WasmModule {
  ParticleSystem: new (count: number, width: number, height: number) => ParticleSystem
  NBodySimulation: new (count: number, width: number, height: number) => NBodySimulation
  blur_image(data: Uint8Array, width: number, height: number, radius: number): Uint8Array
}

export function useWasm() {
  const [wasm, setWasm] = useState<WasmModule | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)

  useEffect(() => {
    async function loadWasm() {
      try {
        const wasmModule = await import("@/wasm/wasm.js")
        await wasmModule.default()
        setWasm(wasmModule as unknown as WasmModule)
      } catch (e) {
        setError(e as Error)
      } finally {
        setLoading(false)
      }
    }
    loadWasm()
  }, [])

  return { wasm, loading, error }
}
