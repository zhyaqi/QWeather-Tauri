import {
  ChevronDown,
  CloudSun,
  CalendarDays,
  Droplets,
  Eye,
  Gauge,
  LocateFixed,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Sunrise,
  Sunset,
  Wind,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { backend, isTauri } from "./api";
import { CityDrawer } from "./components/CityDrawer";
import { SettingsSheet } from "./components/SettingsSheet";
import { TitleBar } from "./components/TitleBar";
import { WeatherArt } from "./components/WeatherArt";
import type {
  AppState,
  City,
  ForecastDay,
  WeatherData,
  WeatherKind,
} from "./types";

interface Toast {
  id: number;
  message: string;
  type: "info" | "success" | "error";
}

function readable(error: unknown) {
  const text = error instanceof Error ? error.message : String(error ?? "");
  return text || "操作失败，请稍后重试。";
}

function regionText(city: City | null) {
  if (!city) return "";
  return [city.adm1 || city.adm2, city.country]
    .filter(Boolean)
    .filter((item, index, values) => values.indexOf(item) === index)
    .join(" · ");
}

function cityHour(city: City | null) {
  const match = /^([+-])(\d{2}):?(\d{2})$/.exec(city?.utcOffset || "+08:00");
  const now = new Date();
  if (!match) return now.getHours();
  const minutes =
    now.getUTCHours() * 60 +
    now.getUTCMinutes() +
    (match[1] === "-" ? -1 : 1) *
      (Number(match[2]) * 60 + Number(match[3]));
  return Math.floor((((minutes % 1440) + 1440) % 1440) / 60);
}

function visualKind(kind: WeatherKind, city: City | null): WeatherKind {
  const hour = cityHour(city);
  const night = hour < 6 || hour >= 19;
  if (kind === "clear" && night) return "clear-night";
  if (kind === "partly" && night) return "partly-night";
  return kind || "cloudy";
}

function formatUpdated(timestamp?: number) {
  if (!timestamp) return "等待更新";
  const date = new Date(timestamp);
  const time = date.toLocaleTimeString("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
  });
  return date.toDateString() === new Date().toDateString()
    ? `今天 ${time} 更新`
    : `${date.getMonth() + 1}月${date.getDate()}日 ${time} 更新`;
}

function formatClock(value: string) {
  const match = /T(\d{2}):(\d{2})/.exec(value || "");
  return match ? `${match[1]}:${match[2]}` : "--:--";
}

function weekday(dateValue: string, index: number) {
  if (index === 0) return "今天";
  if (index === 1) return "明天";
  const date = new Date(`${dateValue}T12:00:00`);
  if (Number.isNaN(date.getTime())) return "--";
  return new Intl.DateTimeFormat("zh-CN", { weekday: "short" })
    .format(date)
    .replace("周", "周");
}

function monthDay(dateValue: string) {
  const match = /^\d{4}-(\d{2})-(\d{2})$/.exec(dateValue);
  return match ? `${Number(match[1])}/${Number(match[2])}` : dateValue;
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function TemperatureRange({ day }: { day: ForecastDay }) {
  const left = clamp(Number(day.min ?? 0) + 15, 8, 82);
  const width = clamp(Number(day.max ?? 0) - Number(day.min ?? 0), 15, 45);
  return (
    <span className="temp-range" aria-hidden="true">
      <span style={{ left: `${left}%`, width: `${width}%` }} />
    </span>
  );
}

function CityPopover({
  state,
  open,
  onClose,
  onSelect,
  onManage,
}: {
  state: AppState;
  open: boolean;
  onClose: () => void;
  onSelect: (id: string) => void;
  onManage: () => void;
}) {
  if (!open) return null;
  return (
    <>
      <button
        type="button"
        className="popover-scrim"
        aria-label="关闭城市菜单"
        onClick={onClose}
      />
      <div className="city-popover">
        <div className="popover-head">
          <span>切换城市</span>
          <small>{state.cities.length} 个位置</small>
        </div>
        <div className="popover-list">
          {state.cities.map((city) => (
            <button
              key={city.id}
              type="button"
              className={`popover-city ${
                city.id === state.selectedCity?.id ? "is-active" : ""
              }`}
              onClick={() => onSelect(city.id)}
            >
              <span className="popover-city-icon">
                {city.source === "location" ? <LocateFixed /> : <MapPin />}
              </span>
              <span>
                <strong>{city.name}</strong>
                <small>
                  {city.source === "location"
                    ? "当前位置"
                    : regionText(city) || "手动添加"}
                </small>
              </span>
              {city.id === state.selectedCity?.id && <i />}
            </button>
          ))}
        </div>
        <button className="manage-cities" type="button" onClick={onManage}>
          <Plus />
          添加或管理城市
        </button>
      </div>
    </>
  );
}

function EmptyPanel({
  configured,
  onSetup,
  onCities,
}: {
  configured: boolean;
  onSetup: () => void;
  onCities: () => void;
}) {
  return (
    <section className="empty-panel">
      <div className="empty-orb">
        <span />
        <CloudSun />
      </div>
      <div>
        <span className="eyebrow">开始使用</span>
        <h2>{configured ? "添加一座你关心的城市" : "打开属于你的天空"}</h2>
        <p>
          {configured
            ? "使用 Windows 定位，或从和风天气全球城市库中搜索。"
            : "连接和风天气 API，即可查看实时天气、七日预报与生活要素。"}
        </p>
        <div className="empty-actions">
          <button className="primary-button" type="button" onClick={onSetup}>
            {configured ? "使用当前位置" : "开始连接"}
          </button>
          <button className="secondary-button" type="button" onClick={onCities}>
            搜索城市
          </button>
        </div>
      </div>
    </section>
  );
}

export default function App() {
  const [state, setState] = useState<AppState | null>(null);
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [locating, setLocating] = useState(false);
  const [citiesOpen, setCitiesOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsFirstRun, setSettingsFirstRun] = useState(false);
  const [cityMenuOpen, setCityMenuOpen] = useState(false);
  const [error, setError] = useState("");
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);
  const stateRef = useRef<AppState | null>(null);

  const commitState = (nextState: AppState) => {
    stateRef.current = nextState;
    setState(nextState);
  };

  const pushToast = (
    message: string,
    type: Toast["type"] = "info",
    duration = 3800,
  ) => {
    const id = ++toastId.current;
    setToasts((items) => [...items, { id, message, type }]);
    window.setTimeout(() => {
      setToasts((items) => items.filter((item) => item.id !== id));
    }, duration);
  };

  const loadWeather = async (cityId: string, force = false) => {
    setError("");
    setLoading((current) => (weather ? current : true));
    if (force) setRefreshing(true);
    try {
      const result = await backend.getWeather(cityId, force);
      setWeather(result.weather);
      if (result.stale && result.error) {
        pushToast(`${result.error} 当前显示上次缓存。`, "error", 5400);
      }
    } catch (reason) {
      const message = readable(reason);
      setError(message);
      pushToast(message, "error", 6000);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const detect = async (silent = false) => {
    const currentState = stateRef.current;
    if (!currentState?.configured) {
      setSettingsFirstRun(true);
      setSettingsOpen(true);
      return;
    }
    if (locating) return;
    setLocating(true);
    try {
      const result = await backend.detectLocation();
      commitState(result.state);
      setCitiesOpen(false);
      setCityMenuOpen(false);
      setWeather(null);
      if (!silent) {
        pushToast(
          `${result.source === "windows" ? "Windows 精确定位" : "IP 近似定位"} · ${result.city.name}`,
          "success",
        );
      }
      await loadWeather(result.city.id, true);
    } catch (reason) {
      const message = readable(reason);
      if (!silent) pushToast(message, "error", 6200);
      if (!currentState.selectedCity) setCitiesOpen(true);
    } finally {
      setLocating(false);
    }
  };

  useEffect(() => {
    let disposed = false;
    const initialize = async () => {
      try {
        const nextState = await backend.bootstrap();
        if (disposed) return;
        commitState(nextState);
        if (!nextState.configured) {
          setSettingsFirstRun(true);
          setSettingsOpen(true);
          setLoading(false);
          return;
        }
        if (nextState.selectedCity) {
          await loadWeather(nextState.selectedCity.id);
          if (
            !disposed &&
            nextState.settings.autoLocate &&
            nextState.selectedCity.source === "location" &&
            isTauri
          ) {
            await detect(true);
          }
        } else if (nextState.settings.autoLocate) {
          setLoading(false);
          await detect(false);
        } else {
          setLoading(false);
          setCitiesOpen(true);
        }
      } catch (reason) {
        if (!disposed) {
          setLoading(false);
          setError(readable(reason));
        }
      }
    };
    initialize();
    return () => {
      disposed = true;
    };
  }, []);

  const selectCity = async (cityId: string) => {
    if (!state || cityId === state.selectedCity?.id) {
      setCitiesOpen(false);
      setCityMenuOpen(false);
      return;
    }
    try {
      setCityMenuOpen(false);
      setCitiesOpen(false);
      setWeather(null);
      const nextState = await backend.selectCity(cityId);
      commitState(nextState);
      if (nextState.selectedCity) await loadWeather(nextState.selectedCity.id);
    } catch (reason) {
      pushToast(readable(reason), "error");
    }
  };

  const addCity = async (city: City) => {
    try {
      const nextState = await backend.addCity(city);
      commitState(nextState);
      setCitiesOpen(false);
      setWeather(null);
      pushToast(`已添加 ${city.name}`, "success");
      await loadWeather(city.id);
    } catch (reason) {
      pushToast(readable(reason), "error");
    }
  };

  const removeCity = async (cityId: string) => {
    const city = state?.cities.find((item) => item.id === cityId);
    if (!city) return;
    if (!window.confirm(`确定删除“${city.name}”吗？`)) return;
    try {
      const wasSelected = state?.selectedCity?.id === cityId;
      const nextState = await backend.removeCity(cityId);
      commitState(nextState);
      if (wasSelected) {
        setWeather(null);
        if (nextState.selectedCity) await loadWeather(nextState.selectedCity.id);
      }
      pushToast(`已删除 ${city.name}`, "success");
    } catch (reason) {
      pushToast(readable(reason), "error");
    }
  };

  const saveSettings = async (nextState: AppState) => {
    const hadCity = Boolean(state?.selectedCity);
    commitState(nextState);
    setSettingsOpen(false);
    setSettingsFirstRun(false);
    pushToast("QWeather 连接成功。", "success");
    if (!hadCity) {
      if (nextState.settings.autoLocate) await detect(false);
      else setCitiesOpen(true);
    } else if (nextState.selectedCity) {
      await loadWeather(nextState.selectedCity.id, true);
    }
  };

  const current = weather?.current;
  const city = state?.selectedCity ?? null;
  const kind = current
    ? visualKind(current.kind, city)
    : ("partly" as WeatherKind);
  const today = weather?.daily[0];
  const sunsetLabel = formatClock(today?.sunset ?? "");
  const sunriseLabel = formatClock(today?.sunrise ?? "");
  const rainLabel = Number.isFinite(today?.precipitationProbability)
    ? `${Math.round(today?.precipitationProbability ?? 0)}%`
    : "--";
  const pageDate = useMemo(
    () =>
      new Intl.DateTimeFormat("zh-CN", {
        month: "long",
        day: "numeric",
        weekday: "long",
      }).format(new Date()),
    [],
  );

  return (
    <div className="app" data-weather={kind}>
      <TitleBar />
      <div className="ambient-bg" aria-hidden="true">
        <span className="ambient-one" />
        <span className="ambient-two" />
        <span className="ambient-three" />
      </div>

      <div className="workspace">
        <header className="topbar">
          <div className="city-anchor">
            <button
              type="button"
              className="city-switcher"
              onClick={() => setCityMenuOpen((value) => !value)}
            >
              <MapPin />
              <span>
                <strong>{city?.name ?? "选择城市"}</strong>
                <small>
                  {city?.source === "location"
                    ? "当前位置"
                    : regionText(city) || "尚未选择"}
                </small>
              </span>
              <ChevronDown className={cityMenuOpen ? "is-open" : ""} />
            </button>
            {state && (
              <CityPopover
                state={state}
                open={cityMenuOpen}
                onClose={() => setCityMenuOpen(false)}
                onSelect={selectCity}
                onManage={() => {
                  setCityMenuOpen(false);
                  setCitiesOpen(true);
                }}
              />
            )}
          </div>

          <nav className="top-actions">
            <button
              type="button"
              className="nav-button"
              onClick={() => setCitiesOpen(true)}
            >
              <Search />
              <span>搜索城市</span>
            </button>
            <button
              type="button"
              className="icon-nav"
              title="刷新天气"
              onClick={() => city && loadWeather(city.id, true)}
              disabled={!city || refreshing}
            >
              <RefreshCw className={refreshing ? "spin" : ""} />
            </button>
            <button
              type="button"
              className="icon-nav"
              title="API 与偏好设置"
              onClick={() => {
                setSettingsFirstRun(false);
                setSettingsOpen(true);
              }}
            >
              <Settings2 />
            </button>
          </nav>
        </header>

        <main className="main-view">
          {!state?.configured || !city ? (
            <EmptyPanel
              configured={Boolean(state?.configured)}
              onSetup={() =>
                state?.configured
                  ? detect(false)
                  : (setSettingsFirstRun(true), setSettingsOpen(true))
              }
              onCities={() => setCitiesOpen(true)}
            />
          ) : (
            <>
              <section className="hero-grid">
                <article className="current-card">
                  <span className="hero-light" aria-hidden="true" />
                  <span className="hero-horizon" aria-hidden="true" />
                  <div className="hero-topline">
                    <span className="live-badge">
                      <i />
                      实时天气
                    </span>
                    <span>{formatUpdated(current?.fetchedAt)}</span>
                  </div>
                  <div className="hero-copy">
                    <span className="hero-city">
                      {city.name}
                      {city.source === "location" && <small>当前位置</small>}
                    </span>
                    <div className="hero-temp">
                      <strong>{current?.temperature ?? "--"}</strong>
                      <sup>°</sup>
                    </div>
                    <div className="hero-condition">
                      <strong>{current?.text ?? "等待天气"}</strong>
                      <span>体感 {current?.feelsLike ?? "--"}°</span>
                    </div>
                  </div>
                  <div className="hero-art-wrap">
                    <WeatherArt kind={kind} />
                  </div>
                  <div className="hero-bottom">
                    <div>
                      <span>今日高低温</span>
                      <strong>
                        {today?.max ?? "--"}° / {today?.min ?? "--"}°
                      </strong>
                    </div>
                    <div>
                      <span>降水概率</span>
                      <strong>{rainLabel}</strong>
                    </div>
                    <div>
                      <span>当前风向</span>
                      <strong>
                        {current?.windDirection ?? "--"}{" "}
                        {current?.windScale != null
                          ? `${Math.round(current.windScale)} 级`
                          : ""}
                      </strong>
                    </div>
                  </div>
                </article>

                <aside className="insight-column">
                  <section className="daylight-card">
                    <div className="card-label">
                      <Sunrise />
                      今日光照
                    </div>
                    <div className="daylight-path">
                      <span className="sunrise-dot" />
                      <span className="daylight-line" />
                      <span className="sunset-dot" />
                    </div>
                    <div className="daylight-times">
                      <span>
                        <Sunrise />
                        <small>日出</small>
                        <strong>{sunriseLabel}</strong>
                      </span>
                      <span>
                        <Sunset />
                        <small>日落</small>
                        <strong>{sunsetLabel}</strong>
                      </span>
                    </div>
                  </section>

                  <div className="metric-grid">
                    <article className="metric-card">
                      <span className="metric-icon humidity"><Droplets /></span>
                      <small>相对湿度</small>
                      <strong>
                        {current?.humidity != null
                          ? `${Math.round(current.humidity)}%`
                          : "--"}
                      </strong>
                    </article>
                    <article className="metric-card">
                      <span className="metric-icon wind"><Wind /></span>
                      <small>风速</small>
                      <strong>
                        {current?.windSpeed != null
                          ? `${current.windSpeed.toFixed(1)} m/s`
                          : "--"}
                      </strong>
                    </article>
                    <article className="metric-card">
                      <span className="metric-icon pressure"><Gauge /></span>
                      <small>气压</small>
                      <strong>
                        {current?.pressure != null
                          ? `${Math.round(current.pressure)} hPa`
                          : "--"}
                      </strong>
                    </article>
                    <article className="metric-card">
                      <span className="metric-icon visibility"><Eye /></span>
                      <small>能见度</small>
                      <strong>
                        {current?.visibilityKm != null
                          ? `${current.visibilityKm} km`
                          : "--"}
                      </strong>
                    </article>
                  </div>
                </aside>
              </section>

              <section className="forecast-panel">
                <div className="section-head">
                  <div>
                    <h2>未来 7 天</h2>
                  </div>
                  <div className="forecast-meta">
                    <CalendarDays />
                    <span>{pageDate}</span>
                  </div>
                </div>
                <div className="forecast-grid">
                  {(weather?.daily ?? []).slice(0, 7).map((day, index) => (
                    <article
                      className={`forecast-day ${index === 0 ? "is-today" : ""}`}
                      key={day.date}
                    >
                      <div className="forecast-date">
                        <strong>{weekday(day.date, index)}</strong>
                        <small>{monthDay(day.date)}</small>
                      </div>
                      <WeatherArt kind={day.kind} small />
                      <span className="forecast-text">{day.text}</span>
                      <TemperatureRange day={day} />
                      <div className="forecast-temps">
                        <strong>{day.max}°</strong>
                        <span>{day.min}°</span>
                      </div>
                      <span className="rain-chance">
                        <Droplets />
                        {day.precipitationProbability != null
                          ? `${Math.round(day.precipitationProbability)}%`
                          : "--"}
                      </span>
                    </article>
                  ))}
                </div>
              </section>
            </>
          )}

          {loading && (
            <div className="loading-cover">
              <span className="loading-orbit" />
              <span>正在整理天空</span>
            </div>
          )}

          {error && !loading && state?.configured && city && (
            <div className="error-banner">
              <span>{error}</span>
              <button type="button" onClick={() => loadWeather(city.id, true)}>
                重试
              </button>
            </div>
          )}

          <footer className="app-footer">
            <span>
              <ShieldCheck />
              位置仅用于查询天气，不在后台持续定位
            </span>
            <button
              type="button"
              onClick={() =>
                isTauri
                  ? openUrl("https://www.qweather.com/")
                  : window.open("https://www.qweather.com/", "_blank")
              }
            >
              天气数据由和风天气 QWeather 提供
            </button>
          </footer>
        </main>
      </div>

      {state && (
        <CityDrawer
          open={citiesOpen}
          state={state}
          onClose={() => setCitiesOpen(false)}
          onAdd={addCity}
          onSelect={selectCity}
          onRemove={removeCity}
          onLocate={() => detect(false)}
          locating={locating}
        />
      )}

      <SettingsSheet
        open={settingsOpen}
        state={state}
        firstRun={settingsFirstRun}
        onClose={() => {
          if (state?.configured) {
            setSettingsOpen(false);
            setSettingsFirstRun(false);
          }
        }}
        onSaved={saveSettings}
      />

      <div className="toast-stack" aria-live="polite">
        {toasts.map((toast) => (
          <div className={`toast ${toast.type}`} key={toast.id}>
            <span />
            {toast.message}
          </div>
        ))}
      </div>
    </div>
  );
}
