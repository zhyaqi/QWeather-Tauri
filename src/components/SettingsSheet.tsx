import {
  Check,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Loader2,
  LocateFixed,
  ShieldCheck,
  Wifi,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { backend, isTauri } from "../api";
import type { AppState } from "../types";

interface SettingsSheetProps {
  open: boolean;
  state: AppState | null;
  firstRun: boolean;
  onClose: () => void;
  onSaved: (state: AppState) => Promise<void>;
}

export function SettingsSheet({
  open,
  state,
  firstRun,
  onClose,
  onSaved,
}: SettingsSheetProps) {
  const [host, setHost] = useState("");
  const [key, setKey] = useState("");
  const [visible, setVisible] = useState(false);
  const [autoLocate, setAutoLocate] = useState(true);
  const [ipFallback, setIpFallback] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setHost(state?.host ?? "");
    setKey("");
    setAutoLocate(state?.settings.autoLocate ?? true);
    setIpFallback(state?.settings.useIpFallback ?? true);
    setError("");
  }, [open, state]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    if (!host.trim()) {
      setError("请填写 QWeather API Host。");
      return;
    }
    if (!key.trim() && !state?.configured) {
      setError("请填写 QWeather API Key。");
      return;
    }
    setSaving(true);
    try {
      const nextState = await backend.saveSettings({
        host,
        key,
        autoLocate,
        useIpFallback: ipFallback,
      });
      setKey("");
      await onSaved(nextState);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className={`drawer-layer ${open ? "is-open" : ""}`}
      aria-hidden={!open}
    >
      <button
        className="drawer-scrim"
        type="button"
        aria-label="关闭设置"
        onClick={onClose}
      />
      <aside className="side-sheet settings-sheet" role="dialog" aria-modal="true">
        <div className="sheet-head">
          <div>
            <span className="eyebrow">{firstRun ? "首次设置" : "偏好设置"}</span>
            <h2>{firstRun ? "连接和风天气" : "API 与偏好"}</h2>
            <p>
              {firstRun
                ? "填入 QWeather 控制台中的专属 Host 和 API Key。"
                : "凭据使用 Windows 凭据管理器安全保存。"}
            </p>
          </div>
          {!firstRun && (
            <button className="round-button" type="button" onClick={onClose}>
              <X />
            </button>
          )}
        </div>

        {firstRun && (
          <div className="welcome-steps">
            <span><strong>01</strong> 创建 QWeather 项目</span>
            <span><strong>02</strong> 生成 API Key</span>
            <span><strong>03</strong> 粘贴专属 API Host</span>
          </div>
        )}

        <form onSubmit={submit}>
          <label className="form-field">
            <span>API Host</span>
            <div className="input-shell">
              <Wifi />
              <input
                value={host}
                onChange={(event) => setHost(event.target.value)}
                placeholder="abcxyz.qweatherapi.com"
                spellCheck={false}
              />
            </div>
            <small>控制台“项目管理”中的 API Host，不包含 https://。</small>
          </label>

          <label className="form-field">
            <span>API Key</span>
            <div className="input-shell">
              <KeyRound />
              <input
                type={visible ? "text" : "password"}
                value={key}
                onChange={(event) => setKey(event.target.value)}
                placeholder={
                  state?.configured ? "已安全保存，留空保持不变" : "粘贴 API Key"
                }
                spellCheck={false}
              />
              <button
                className="inline-icon"
                type="button"
                onClick={() => setVisible((value) => !value)}
                aria-label={visible ? "隐藏 API Key" : "显示 API Key"}
              >
                {visible ? <EyeOff /> : <Eye />}
              </button>
            </div>
          </label>

          <div className="preference-list">
            <label className="preference-row">
              <span className="pref-icon"><LocateFixed /></span>
              <span>
                <strong>自动刷新定位城市</strong>
                <small>启动时更新当前位置坐标</small>
              </span>
              <input
                type="checkbox"
                checked={autoLocate}
                onChange={(event) => setAutoLocate(event.target.checked)}
              />
              <span className="toggle" />
            </label>
            <label className="preference-row">
              <span className="pref-icon"><Wifi /></span>
              <span>
                <strong>允许 IP 近似定位</strong>
                <small>系统定位失败时使用公网 IP 估算</small>
              </span>
              <input
                type="checkbox"
                checked={ipFallback}
                onChange={(event) => setIpFallback(event.target.checked)}
              />
              <span className="toggle" />
            </label>
          </div>

          {error && <div className="form-error">{error}</div>}

          <div className="sheet-actions">
            <button
              type="button"
              className="source-link"
              onClick={() =>
                isTauri
                  ? openUrl("https://console.qweather.com/")
                  : window.open("https://console.qweather.com/", "_blank")
              }
            >
              QWeather 控制台 <ExternalLink />
            </button>
            <button className="primary-button" type="submit" disabled={saving}>
              {saving ? <Loader2 className="spin" /> : <Check />}
              {saving ? "正在验证" : "验证并保存"}
            </button>
          </div>
        </form>

        <div className="privacy-card">
          <ShieldCheck />
          <span>
            <strong>本地优先</strong>
            API Key 保存在 Windows 凭据管理器。经纬度仅用于向 QWeather 查询天气，不记录移动轨迹。
          </span>
        </div>
        <div className="license-row">
          <span>
            <FileText />
            开源协议
          </span>
          <button
            type="button"
            onClick={() =>
              isTauri
                ? openUrl("https://github.com/zhyaqi/QWeather-Tauri/blob/main/LICENSE")
                : window.open(
                    "https://github.com/zhyaqi/QWeather-Tauri/blob/main/LICENSE",
                    "_blank",
                  )
            }
          >
            MIT License <ExternalLink />
          </button>
        </div>
      </aside>
    </div>
  );
}
