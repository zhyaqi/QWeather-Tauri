import { invoke } from "@tauri-apps/api/core";
import type {
  AppState,
  City,
  LocationResult,
  SaveSettingsInput,
  WeatherData,
  WeatherEnvelope,
} from "./types";

export const isTauri =
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

const demoCities: City[] = [
  {
    id: "101210101",
    name: "杭州",
    adm1: "浙江省",
    adm2: "杭州",
    country: "中国",
    lat: "30.27",
    lon: "120.16",
    tz: "Asia/Shanghai",
    utcOffset: "+08:00",
    source: "location",
    addedAt: Date.now(),
  },
  {
    id: "101020100",
    name: "上海",
    adm1: "上海市",
    adm2: "上海",
    country: "中国",
    lat: "31.23",
    lon: "121.47",
    tz: "Asia/Shanghai",
    utcOffset: "+08:00",
    source: "manual",
    addedAt: Date.now() - 1000,
  },
  {
    id: "101010100",
    name: "北京",
    adm1: "北京市",
    adm2: "北京",
    country: "中国",
    lat: "39.90",
    lon: "116.41",
    tz: "Asia/Shanghai",
    utcOffset: "+08:00",
    source: "manual",
    addedAt: Date.now() - 2000,
  },
];

let demoState: AppState = {
  configured: true,
  host: "demo.qweatherapi.com",
  settings: { autoLocate: true, useIpFallback: true },
  cities: demoCities,
  selectedCity: demoCities[0],
};

function demoWeather(city: City): WeatherData {
  const now = new Date();
  const kinds = [
    ["晴间多云", "103", "partly"] as const,
    ["多云", "101", "cloudy"] as const,
    ["阵雨", "300", "rain"] as const,
    ["晴", "100", "clear"] as const,
    ["晴", "100", "clear"] as const,
    ["阴", "104", "cloudy"] as const,
    ["小雨", "305", "rain"] as const,
  ];
  const daily = kinds.map((condition, index) => {
    const date = new Date(now);
    date.setDate(date.getDate() + index);
    return {
      date: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`,
      max: [23, 21, 19, 24, 25, 22, 20][index],
      min: [16, 15, 14, 15, 17, 16, 14][index],
      text: condition[0],
      textNight: index % 2 === 0 ? "多云" : "晴间多云",
      code: condition[1],
      kind: condition[2],
      precipitationProbability: [20, 18, 76, 8, 4, 28, 65][index],
      precipitation: [0, 0, 4.8, 0, 0, 0, 3.2][index],
      uvIndex: [4, 3, 2, 5, 5, 3, 2][index],
      sunrise: "2026-11-05T06:19+08:00",
      sunset: "2026-11-05T17:03+08:00",
    };
  });
  return {
    cacheVersion: 1,
    cityId: city.id,
    current: {
      fetchedAt: Date.now(),
      temperature: city.id === "101010100" ? 17 : 21,
      feelsLike: city.id === "101010100" ? 15 : 20,
      text: "晴间多云",
      code: "103",
      kind: "partly",
      humidity: 64,
      cloudCover: 36,
      pressure: 1014,
      visibilityKm: 18.6,
      windDirection: "东南风",
      windScale: 2,
      windSpeed: 3.4,
      precipitation: 0,
    },
    daily,
  };
}

const demoApi = {
  async bootstrap(): Promise<AppState> {
    return demoState;
  },
  async saveSettings(input: SaveSettingsInput): Promise<AppState> {
    demoState = {
      ...demoState,
      configured: true,
      host: input.host || demoState.host,
      settings: {
        autoLocate: input.autoLocate ?? demoState.settings.autoLocate,
        useIpFallback: input.useIpFallback ?? demoState.settings.useIpFallback,
      },
    };
    return demoState;
  },
  async searchCities(query: string): Promise<City[]> {
    const places: City[] = [
      ...demoCities,
      {
        id: "101270101",
        name: "成都",
        adm1: "四川省",
        adm2: "成都",
        country: "中国",
        lat: "30.57",
        lon: "104.07",
        tz: "Asia/Shanghai",
        utcOffset: "+08:00",
        source: "manual",
        addedAt: 0,
      },
      {
        id: "101280101",
        name: "广州",
        adm1: "广东省",
        adm2: "广州",
        country: "中国",
        lat: "23.13",
        lon: "113.26",
        tz: "Asia/Shanghai",
        utcOffset: "+08:00",
        source: "manual",
        addedAt: 0,
      },
    ];
    const normalized = query.trim().toLowerCase();
    return places.filter((city) =>
      `${city.name}${city.adm1}`.toLowerCase().includes(normalized),
    );
  },
  async addCity(city: City): Promise<AppState> {
    if (!demoState.cities.some((item) => item.id === city.id)) {
      demoState = {
        ...demoState,
        cities: [...demoState.cities, city],
      };
    }
    demoState = { ...demoState, selectedCity: city };
    return demoState;
  },
  async selectCity(cityId: string): Promise<AppState> {
    demoState = {
      ...demoState,
      selectedCity: demoState.cities.find((city) => city.id === cityId) ?? null,
    };
    return demoState;
  },
  async removeCity(cityId: string): Promise<AppState> {
    demoState = {
      ...demoState,
      cities: demoState.cities.filter((city) => city.id !== cityId),
      selectedCity:
        demoState.selectedCity?.id === cityId
          ? demoState.cities.find((city) => city.id !== cityId) ?? null
          : demoState.selectedCity,
    };
    return demoState;
  },
  async getWeather(cityId: string): Promise<WeatherEnvelope> {
    const city =
      demoState.cities.find((item) => item.id === cityId) ??
      demoState.selectedCity ??
      demoCities[0];
    return {
      weather: demoWeather(city),
      stale: false,
      cached: false,
      error: null,
    };
  },
  async detectLocation(): Promise<LocationResult> {
    demoState = { ...demoState, selectedCity: demoCities[0] };
    return {
      state: demoState,
      city: demoCities[0],
      source: "windows",
      accuracy: 28,
    };
  },
};

export const backend = {
  async bootstrap(): Promise<AppState> {
    return isTauri ? invoke<AppState>("bootstrap") : demoApi.bootstrap();
  },
  async saveSettings(input: SaveSettingsInput): Promise<AppState> {
    return isTauri
      ? invoke<AppState>("save_settings", { input })
      : demoApi.saveSettings(input);
  },
  async searchCities(query: string): Promise<City[]> {
    return isTauri
      ? invoke<City[]>("search_cities", { query })
      : demoApi.searchCities(query);
  },
  async addCity(city: City): Promise<AppState> {
    return isTauri ? invoke<AppState>("add_city", { city }) : demoApi.addCity(city);
  },
  async selectCity(cityId: string): Promise<AppState> {
    return isTauri
      ? invoke<AppState>("select_city", { cityId })
      : demoApi.selectCity(cityId);
  },
  async removeCity(cityId: string): Promise<AppState> {
    return isTauri
      ? invoke<AppState>("remove_city", { cityId })
      : demoApi.removeCity(cityId);
  },
  async getWeather(cityId: string, force = false): Promise<WeatherEnvelope> {
    return isTauri
      ? invoke<WeatherEnvelope>("get_weather", { cityId, force })
      : demoApi.getWeather(cityId);
  },
  async detectLocation(): Promise<LocationResult> {
    return isTauri ? invoke<LocationResult>("detect_location") : demoApi.detectLocation();
  },
};
