// A native disabled button drops focus while a request is pending. Keep the
// trigger tabbable, reject repeat activation, and only move focus if it still owns it.
export function beginButtonTask(button: HTMLButtonElement) {
  if (button.disabled || button.ariaBusy === "true") return;
  button.ariaBusy = "true";
  button.ariaDisabled = "true";
  return (render?: () => HTMLElement | null | undefined): void => {
    const ownsFocus = document.activeElement === button;
    button.ariaBusy = null;
    button.ariaDisabled = null;
    const next = render?.();
    if (ownsFocus && next?.isConnected) next.focus();
  };
}
