export type WeatherKind =
  | "clear"
  | "partly"
  | "cloudy"
  | "rain"
  | "thunder"
  | "snow"
  | "fog"
  | "wind"
  | "clear-night"
  | "partly-night";

export interface City {
  id: string;
  name: string;
  adm1: string;
  adm2: string;
  country: string;
  lat: string;
  lon: string;
  tz: string;
  utcOffset: string;
  source: "location" | "manual";
  addedAt: number;
}

export interface Settings {
  autoLocate: boolean;
  useIpFallback: boolean;
}

export interface AppState {
  configured: boolean;
  host: string;
  settings: Settings;
  cities: City[];
  selectedCity: City | null;
}

export interface CurrentWeather {
  fetchedAt: number;
  temperature: number | null;
  feelsLike: number | null;
  text: string;
  code: string;
  kind: WeatherKind;
  humidity: number | null;
  cloudCover: number | null;
  pressure: number | null;
  visibilityKm: number | null;
  windDirection: string;
  windScale: number | null;
  windSpeed: number | null;
  precipitation: number | null;
}

export interface ForecastDay {
  date: string;
  max: number | null;
  min: number | null;
  text: string;
  textNight: string;
  code: string;
  kind: WeatherKind;
  precipitationProbability: number | null;
  precipitation: number | null;
  uvIndex: number | null;
  sunrise: string;
  sunset: string;
}

export interface WeatherData {
  cacheVersion: number;
  cityId: string;
  current: CurrentWeather;
  daily: ForecastDay[];
}

export interface WeatherEnvelope {
  weather: WeatherData;
  stale: boolean;
  cached: boolean;
  error: string | null;
}

export interface LocationResult {
  state: AppState;
  city: City;
  source: "windows" | "ip";
  accuracy: number | null;
}

export interface SaveSettingsInput {
  host: string;
  key: string;
  autoLocate?: boolean;
  useIpFallback?: boolean;
}
