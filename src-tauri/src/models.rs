use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct City {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub adm1: String,
    #[serde(default)]
    pub adm2: String,
    #[serde(default)]
    pub country: String,
    pub lat: String,
    pub lon: String,
    #[serde(default)]
    pub tz: String,
    #[serde(default)]
    pub utc_offset: String,
    #[serde(default = "default_source")]
    pub source: String,
    #[serde(default)]
    pub added_at: i64,
}

fn default_source() -> String {
    "manual".to_string()
}

impl City {
    pub fn from_lookup(value: &serde_json::Value, source: &str) -> Self {
        Self {
            id: text(value, "id"),
            name: text(value, "name"),
            adm1: text(value, "adm1"),
            adm2: text(value, "adm2"),
            country: text(value, "country"),
            lat: text(value, "lat"),
            lon: text(value, "lon"),
            tz: text(value, "tz"),
            utc_offset: text(value, "utcOffset"),
            source: source.to_string(),
            added_at: now_millis(),
        }
    }

    pub fn coordinate(id: String, name: String, lat: f64, lon: f64) -> Self {
        Self {
            id,
            name,
            adm1: String::new(),
            adm2: String::new(),
            country: String::new(),
            lat: format!("{lat:.2}"),
            lon: format!("{lon:.2}"),
            tz: "Asia/Shanghai".to_string(),
            utc_offset: "+08:00".to_string(),
            source: "location".to_string(),
            added_at: now_millis(),
        }
    }
}

fn text(value: &serde_json::Value, key: &str) -> String {
    value
        .get(key)
        .and_then(|item| item.as_str())
        .unwrap_or_default()
        .to_string()
}

pub fn now_millis() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    pub auto_locate: bool,
    pub use_ip_fallback: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            auto_locate: true,
            use_ip_fallback: true,
        }
    }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppState {
    pub configured: bool,
    pub host: String,
    pub settings: Settings,
    pub cities: Vec<City>,
    pub selected_city: Option<City>,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CurrentWeather {
    pub fetched_at: i64,
    pub temperature: Option<f64>,
    pub feels_like: Option<f64>,
    pub text: String,
    pub code: String,
    pub kind: String,
    pub humidity: Option<f64>,
    pub cloud_cover: Option<f64>,
    pub pressure: Option<f64>,
    pub visibility_km: Option<f64>,
    pub wind_direction: String,
    pub wind_scale: Option<f64>,
    pub wind_speed: Option<f64>,
    pub precipitation: Option<f64>,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ForecastDay {
    pub date: String,
    pub max: Option<f64>,
    pub min: Option<f64>,
    pub text: String,
    pub text_night: String,
    pub code: String,
    pub kind: String,
    pub precipitation_probability: Option<f64>,
    pub precipitation: Option<f64>,
    pub uv_index: Option<f64>,
    pub sunrise: String,
    pub sunset: String,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WeatherData {
    pub cache_version: u32,
    pub city_id: String,
    pub current: CurrentWeather,
    pub daily: Vec<ForecastDay>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WeatherEnvelope {
    pub weather: WeatherData,
    pub stale: bool,
    pub cached: bool,
    pub error: Option<String>,
}

#[derive(Clone, Debug)]
pub struct GeoPoint {
    pub latitude: f64,
    pub longitude: f64,
    pub accuracy: Option<f64>,
    pub source: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocationResult {
    pub state: AppState,
    pub city: City,
    pub source: String,
    pub accuracy: Option<f64>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveSettingsInput {
    pub host: String,
    #[serde(default)]
    pub key: String,
    pub auto_locate: Option<bool>,
    pub use_ip_fallback: Option<bool>,
}
