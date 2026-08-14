import { AppliedUi, DeviceState, RejectReason } from '../types';

// In-memory device state. On restart the client returns to factory v10 and then
// re-applies whatever /manifest currently recommends — enough for the lab.
const EMBEDDED_VERSION = 10;

let ui: AppliedUi = {
  banner: '',
  runtimeMarker: '',
  entries: [],
};
let appliedVersion = 0;
let appliedHash = '';
let lastRejectReason: RejectReason = null;

// Called with the UI produced by EXECUTING a bundle in the sandbox. runtimeMarker
// therefore always originates from bundle code, never from the manifest.
export function setUi(next: AppliedUi): void {
  ui = next;
}

// Called by the apply path once a bundle has executed successfully. appliedVersion
// is the release the client accepted; appliedHash is the digest of the bytes that
// actually ran.
export function commitApplied(version: number, hash: string): void {
  appliedVersion = version;
  appliedHash = hash;
  lastRejectReason = null;
}

export function setRejectReason(reason: RejectReason): void {
  lastRejectReason = reason;
}

export function getUi(): AppliedUi {
  return ui;
}

export function getAppliedVersion(): number {
  return appliedVersion;
}

export function getState(): DeviceState {
  return {
    runtimeVersion: '1',
    embeddedVersion: EMBEDDED_VERSION,
    appliedVersion,
    appliedHash,
    runtimeMarker: ui.runtimeMarker,
    banner: ui.banner,
    lastRejectReason,
  };
}
