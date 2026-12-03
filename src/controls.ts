export type ActionFace = 'coach' | 'analyzing' | 'shutter';

/** Locked means the center button coaches. Unlocked means it is the shutter. */
export function actionFace(locked: boolean, busy: boolean): ActionFace {
  if (!locked) return 'shutter';
  return busy ? 'analyzing' : 'coach';
}

export function canCapture(locked: boolean): boolean {
  return !locked;
}

export function safetyLabel(locked: boolean): string {
  return locked ? '🔒 AI 觀看' : '🔓 解鎖拍照';
}
