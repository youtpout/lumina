import { setBackend, setProofSystemBackend } from "o1js"

/**
 * Selects the proof system backend for the whole test run, so the suites (and the
 * verification key checks in particular) can be run on the Rust Pickles backend the dex
 * worker uses:
 *
 *   LUMINA_PROOF_BACKEND=rust moon run contracts:test-vk
 *
 * Defaults to the OCaml backend, which is what CI checks.
 */
const proofBackend = process.env.LUMINA_PROOF_BACKEND ?? "o1js"
if (proofBackend === "rust") {
  setProofSystemBackend("rust")
  // `wasm` is the transport the browser uses; `native` goes through mina-runtime.
  setBackend((process.env.LUMINA_PROOF_TRANSPORT ?? "wasm") as "wasm" | "native")
}
console.log(`[tests] proof system backend: ${proofBackend}`)
