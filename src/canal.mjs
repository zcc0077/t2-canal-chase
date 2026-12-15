export const BANK_HEIGHT = 5.8;
export const JUNCTION_Z = 1086;
export const LOW_OVERPASS_Z = JUNCTION_Z + 88;
export const GATE_Z = JUNCTION_Z - 48;
export const GATE_CONTACT_Z = GATE_Z - 2.5;
export const BRIDGE_DEPTH = 7.3;
export const CENTER_PILLAR_HALF_WIDTH = .775;
const FIRST_BRIDGE_Z = 142;
const BRIDGE_SPACING = 230;

export function firstBridgeFrom(z) {
  return FIRST_BRIDGE_Z+Math.max(0,Math.ceil((z-FIRST_BRIDGE_Z)/BRIDGE_SPACING))*BRIDGE_SPACING;
}

export function nextBridgeAfter(z) {
  return z+BRIDGE_SPACING;
}

export function bridgeOnRoute(z) {
  return Math.abs(z-JUNCTION_Z)>=27;
}

export function hasCenterPillar(z) {
  return z>JUNCTION_Z+184 && bridgeOnRoute(z);
}

export function dividerSpan(z) {
  const taper = Math.max(0, Math.min(1, (JUNCTION_Z - z) / 66));
  const half = .36 + 2.99 * taper;
  return [13.15 - half, 13.15 + half];
}

export function dividerRiderX(z, steeringX) {
  const [left, right] = dividerSpan(z);
  const nearGate = Math.max(0, 1 - Math.abs(z - GATE_Z) / 13);
  const approach = nearGate * nearGate * (3 - 2 * nearGate);
  const room = ((right - left) / 2 - .36) * (1 - .74 * approach);
  return (left + right) / 2 + room * Math.max(-1, Math.min(1, steeringX / 6.5));
}
