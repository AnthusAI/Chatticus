import { createRequire } from "node:module";
import type * as DogwoodWasm from "@aws/dogwood-wasm";

/** The Dogwood WebAssembly module. */
export type DogwoodModule = typeof DogwoodWasm;

let loadedModule: DogwoodModule | null = null;
let moduleTrapped = false;

/**
 * Load the Dogwood module once per process. The package reads its wasm file from beside its own script, so it is loaded
 * with `require` from the installed package and never bundled into the function's script.
 */
export function loadDogwoodModule(): DogwoodModule {
	if (moduleTrapped) throw new Error("The Dogwood module trapped earlier in this process and is no longer usable.");
	loadedModule ??= createRequire(import.meta.url)("@aws/dogwood-wasm") as DogwoodModule;
	return loadedModule;
}

/** Record that a call trapped. The package documents that every later call into the module may then fail, so none are made. */
export function markDogwoodModuleTrapped(): void {
	moduleTrapped = true;
}

/** Whether an error is a trap of the wasm module itself, as opposed to a refusal of one event. */
export const isDogwoodTrap = (error: unknown): boolean => typeof WebAssembly !== "undefined" && error instanceof WebAssembly.RuntimeError;
