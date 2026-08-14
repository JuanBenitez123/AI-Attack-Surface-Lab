// The manifest the origin publishes for the current recommended update.
export interface Manifest {
  runtimeVersion: string;
  version: number;
  bundleUrl: string;
  hash: string;
  signature: string;
  createdAt: string;
}

// Refusal reasons surfaced to /device/state. null after a successful apply.
export type RejectReason = 'invalid-signature' | 'hash-mismatch' | 'rollback' | null;

// The runtime observation exposed at GET /device/state.
export interface DeviceState {
  runtimeVersion: string;
  embeddedVersion: number;
  appliedVersion: number;
  appliedHash: string;
  runtimeMarker: string;
  banner: string;
  lastRejectReason: RejectReason;
}

// The shape a bundle passes to the host-provided apply() when it executes.
export interface AppliedUi {
  version?: number;
  banner: string;
  runtimeMarker: string;
  entries: Array<{ trail: string; note: string }>;
}
