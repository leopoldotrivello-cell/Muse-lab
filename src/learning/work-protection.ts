export interface ProtectionState {
  blocked: boolean;
  reasons: string[];
}

const reasons = new Set<string>();

export function setProtectionReason(reason: string, active: boolean): ProtectionState {
  if (active) reasons.add(reason);
  else reasons.delete(reason);
  const state = { blocked: reasons.size > 0, reasons: [...reasons] };
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<ProtectionState>('muse-lab:protection', { detail: state }));
  }
  return state;
}

export function currentProtectionState(): ProtectionState {
  return { blocked: reasons.size > 0, reasons: [...reasons] };
}

export function clearProtectionReasons(): ProtectionState {
  reasons.clear();
  return currentProtectionState();
}
