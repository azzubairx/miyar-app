/**
 * Printing works differently in the browser and inside the Android shell.
 * The native bridge is injected by MainActivity as `MiyarAndroid`.
 */
export function printPage(): void {
  const bridge = (window as { MiyarAndroid?: { print?: () => void } }).MiyarAndroid;
  if (bridge?.print) {
    bridge.print();
    return;
  }
  window.print();
}
