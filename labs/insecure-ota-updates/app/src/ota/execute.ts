import vm from 'vm';
import { AppliedUi } from '../types';

// The OTA runtime: the sandbox that APPLIES a bundle. A bundle is real
// JavaScript, and applying it means EXECUTING it. The only capability handed to
// that code is a single apply() function that describes the new device screen.
// No require, process, Buffer, fs, or fetch is exposed. This is a didactic
// stand-in for a React Native / Expo-style updates client, not a real one; it
// demonstrates code execution WITHIN the OTA runtime, nothing about breaking out
// of it.
export function executeBundle(source: string): AppliedUi {
  let captured: AppliedUi | null = null;

  const apply = (ui: unknown): void => {
    if (
      !ui ||
      typeof ui !== 'object' ||
      typeof (ui as AppliedUi).banner !== 'string' ||
      typeof (ui as AppliedUi).runtimeMarker !== 'string'
    ) {
      throw new Error('bundle apply() must supply banner and runtimeMarker');
    }
    const u = ui as AppliedUi;
    captured = {
      version: u.version,
      banner: u.banner,
      runtimeMarker: u.runtimeMarker,
      entries: Array.isArray(u.entries) ? u.entries : [],
    };
  };

  // Run the bundle. A throw here (bad bundle) propagates to the caller, which
  // keeps the previously applied bundle in force.
  vm.runInNewContext(source, { apply }, { timeout: 1000 });

  if (!captured) {
    throw new Error('bundle did not call apply()');
  }
  return captured;
}
