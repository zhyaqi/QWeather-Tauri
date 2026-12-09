import {
  Check,
  Loader2,
  MapPin,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { backend } from "../api";
import type { AppState, City } from "../types";

interface CityDrawerProps {
  open: boolean;
  state: AppState;
  onClose: () => void;
  onAdd: (city: City) => Promise<void>;
  onSelect: (cityId: string) => Promise<void>;
  onRemove: (cityId: string) => Promise<void>;
  onLocate: () => Promise<void>;
  locating: boolean;
}

function locationText(city: City) {
  return [city.adm1, city.adm2, city.country]
    .filter(Boolean)
    .filter((item, index, values) => values.indexOf(item) === index)
    .join(" · ");
}

export function CityDrawer({
  open,
  state,
  onClose,
  onAdd,
  onSelect,
  onRemove,
  onLocate,
  locating,
}: CityDrawerProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<City[]>([]);
  const [searching, setSearching] = useState(false);
  const [message, setMessage] = useState("输入城市名称开始搜索");
  const requestRef = useRef(0);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setResults([]);
      setMessage("输入城市名称开始搜索");
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (timerRef.current) window.clearTimeout(timerRef.current);
    const value = query.trim();
    if (!value) {
      setResults([]);
      setMessage("输入城市名称开始搜索");
      setSearching(false);
      return;
    }
    timerRef.current = window.setTimeout(async () => {
      const requestId = ++requestRef.current;
      setSearching(true);
      setMessage("正在查询全球城市库…");
      try {
        const found = await backend.searchCities(value);
        if (requestId !== requestRef.current) return;
        setResults(found);
        setMessage(
          found.length
            ? `找到 ${found.length} 个地点`
            : "没有找到匹配的城市，请尝试完整名称。",
        );
      } catch (error) {
        if (requestId !== requestRef.current) return;
        setResults([]);
        setMessage(
          error instanceof Error ? error.message : String(error),
        );
      } finally {
        if (requestId === requestRef.current) setSearching(false);
      }
    }, 360);
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [query, open]);

  return (
    <div
      className={`drawer-layer ${open ? "is-open" : ""}`}
      aria-hidden={!open}
    >
      <button
        className="drawer-scrim"
        type="button"
        aria-label="关闭城市管理"
        onClick={onClose}
      />
      <aside className="side-sheet city-sheet" role="dialog" aria-modal="true">
        <div className="sheet-head">
          <div>
            <h2>城市与位置</h2>
            <p>搜索城市、Location ID，或粘贴“经度,纬度”。</p>
          </div>
          <button className="round-button" type="button" onClick={onClose}>
            <X />
          </button>
        </div>

        <button
          className="locate-row"
          type="button"
          onClick={onLocate}
          disabled={locating}
        >
          <span className="locate-badge">
            {locating ? <Loader2 className="spin" /> : <MapPin />}
          </span>
          <span>
            <strong>{locating ? "正在获取位置" : "使用当前位置"}</strong>
            <small>优先使用 Windows 位置服务</small>
          </span>
          <Plus />
        </button>

        <label className="search-field">
          <Search />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索城市名称"
            spellCheck={false}
          />
          {searching && <Loader2 className="spin search-loader" />}
        </label>

        <div className="search-caption">{message}</div>
        {results.length > 0 && (
          <div className="search-results">
            {results.map((city) => {
              const added = state.cities.some((item) => item.id === city.id);
              return (
                <button
                  type="button"
                  className="result-row"
                  key={city.id}
                  disabled={added}
                  onClick={() => onAdd(city)}
                >
                  <span className="result-pin">
                    <MapPin />
                  </span>
                  <span>
                    <strong>{city.name}</strong>
                    <small>{locationText(city) || `Location ID ${city.id}`}</small>
                  </span>
                  <span className="result-action">
                    {added ? <Check /> : <Plus />}
                    {added ? "已添加" : "添加"}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        <div className="saved-heading">
          <span>已保存城市</span>
          <span>{state.cities.length}</span>
        </div>
        <div className="saved-list">
          {state.cities.length === 0 && (
            <div className="saved-empty">还没有保存任何城市</div>
          )}
          {state.cities.map((city, index) => (
            <div
              className={`saved-row ${
                city.id === state.selectedCity?.id ? "is-current" : ""
              }`}
              key={city.id}
            >
              <button
                type="button"
                className="saved-main"
                onClick={() => onSelect(city.id)}
              >
                <span className="saved-index">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span className="saved-copy">
                  <strong>{city.name}</strong>
                  <small>
                    {city.source === "location"
                      ? "当前位置"
                      : locationText(city) || "手动添加"}
                  </small>
                </span>
              </button>
              <button
                type="button"
                className="saved-delete"
                title={`删除 ${city.name}`}
                onClick={() => onRemove(city.id)}
              >
                <Trash2 />
              </button>
            </div>
          ))}
        </div>
      </aside>
    </div>
  );
}
