import { getCurrentWindow } from "@tauri-apps/api/window";
import { Minus, Square, X } from "lucide-react";
import { isTauri } from "../api";
import appIcon from "../../assets/icon.svg";

export function TitleBar() {
  const appWindow = isTauri ? getCurrentWindow() : null;

  return (
    <header className="titlebar" data-tauri-drag-region>
      <div className="window-brand" data-tauri-drag-region>
        <img className="window-logo" src={appIcon} alt="" />
        <span>Q天气</span>
      </div>
      <div className="window-caption" data-tauri-drag-region>
        和风天气 · Windows 11
      </div>
      <div className="window-controls">
        <button
          type="button"
          title="最小化"
          onClick={() => appWindow?.minimize()}
        >
          <Minus />
        </button>
        <button
          type="button"
          title="最大化"
          onClick={() => appWindow?.toggleMaximize()}
        >
          <Square />
        </button>
        <button
          type="button"
          className="close"
          title="关闭"
          onClick={() => appWindow?.close()}
        >
          <X />
        </button>
      </div>
    </header>
  );
}
