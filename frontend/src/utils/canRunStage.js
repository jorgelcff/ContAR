import { isSoftwareWebGL } from './softwareWebgl';

/** A live narrator is worth its download only where it can run and is wanted. */
export function canRunStage() {
  if (navigator.connection?.saveData) return false;
  return !isSoftwareWebGL();
}
