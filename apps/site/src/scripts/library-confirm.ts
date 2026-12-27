import { pageSignal } from "./page-lifecycle";

// Native window.confirm blocks delivery of storage changes from other tabs.
// Keep the page responsive, then let the caller edit the latest library.
export function confirmLibraryChange(
  root: HTMLElement,
  { title, scope, note, action }: { title: string; scope: string; note: string; action: string },
  accept: () => void,
) {
  const dialog = root.querySelector<HTMLDialogElement>("[data-library-confirm]")!;
  if (dialog.open) return;
  const summary = dialog.querySelector<HTMLElement>("#library-confirm-scope")!;
  summary.textContent = scope;
  summary.hidden = !scope;
  dialog.querySelector<HTMLElement>("#library-confirm-title")!.textContent = title;
  dialog.querySelector<HTMLElement>("#library-confirm-note")!.textContent = note;
  dialog.querySelector<HTMLElement>("[data-library-accept]")!.textContent = action;
  // Escape does not set a new returnValue on a reused dialog.
  dialog.returnValue = "";
  dialog.addEventListener("close", () => {
    if (dialog.returnValue === "confirm") accept();
  }, { once: true, signal: pageSignal() });
  dialog.showModal();
}
