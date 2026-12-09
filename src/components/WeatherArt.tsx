import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSnow,
  CloudSun,
  MoonStar,
  SunMedium,
  Wind,
} from "lucide-react";
import type { WeatherKind } from "../types";

const iconMap = {
  clear: SunMedium,
  partly: CloudSun,
  cloudy: Cloud,
  rain: CloudRain,
  thunder: CloudLightning,
  snow: CloudSnow,
  fog: CloudFog,
  wind: Wind,
  "clear-night": MoonStar,
  "partly-night": CloudMoon,
};

export function WeatherArt({
  kind,
  small = false,
}: {
  kind: WeatherKind;
  small?: boolean;
}) {
  const Icon = iconMap[kind] ?? Cloud;
  return (
    <span className={`weather-symbol ${small ? "is-small" : ""}`}>
      {!small && <span className="symbol-orbit orbit-one" />}
      {!small && <span className="symbol-orbit orbit-two" />}
      <Icon
        aria-hidden="true"
        strokeWidth={small ? 1.75 : 1.35}
      />
    </span>
  );
}
