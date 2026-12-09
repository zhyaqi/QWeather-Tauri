use std::{
    collections::HashMap,
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
};

use keyring::Entry;
use serde::{Deserialize, Serialize};

use crate::models::{
    now_millis, AppState, City, Settings, WeatherData,
};

const KEYRING_SERVICE: &str = "com.zyq.qweather";
const KEYRING_USER: &str = "qweather-api-key";

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CachedWeather {
    saved_at: i64,
    weather: WeatherData,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PersistentData {
    version: u32,
    host: String,
    settings: Settings,
    cities: Vec<City>,
    selected_city_id: String,
    #[serde(default)]
    cache: HashMap<String, CachedWeather>,
}

impl Default for PersistentData {
    fn default() -> Self {
        Self {
            version: 1,
            host: String::new(),
            settings: Settings::default(),
            cities: Vec::new(),
            selected_city_id: String::new(),
            cache: HashMap::new(),
        }
    }
}

pub struct AppStore {
    data_file: PathBuf,
    data: Mutex<PersistentData>,
}

impl AppStore {
    pub fn load(app_data_dir: &Path) -> Result<Self, String> {
        fs::create_dir_all(app_data_dir).map_err(|error| error.to_string())?;
        let data_file = app_data_dir.join("state.json");
        let data = fs::read_to_string(&data_file)
            .ok()
            .and_then(|text| serde_json::from_str::<PersistentData>(&text).ok())
            .unwrap_or_default();
        Ok(Self {
            data_file,
            data: Mutex::new(data),
        })
    }

    fn save_locked(&self, data: &PersistentData) -> Result<(), String> {
        let temp = self.data_file.with_extension("json.tmp");
        let text = serde_json::to_string_pretty(data).map_err(|error| error.to_string())?;
        fs::write(&temp, text).map_err(|error| error.to_string())?;
        if self.data_file.exists() {
            fs::copy(&temp, &self.data_file).map_err(|error| error.to_string())?;
            fs::remove_file(temp).map_err(|error| error.to_string())
        } else {
            fs::rename(temp, &self.data_file).map_err(|error| error.to_string())
        }
    }

    fn keyring_entry(&self) -> Result<Entry, String> {
        Entry::new(KEYRING_SERVICE, KEYRING_USER).map_err(|error| error.to_string())
    }

    pub fn api_key(&self) -> Result<String, String> {
        self.keyring_entry()?
            .get_password()
            .map_err(|error| format!("无法读取已保存的 API Key：{error}"))
    }

    pub fn configured(&self) -> bool {
        self.host().is_some_and(|host| !host.is_empty()) && self.api_key().is_ok()
    }

    pub fn host(&self) -> Option<String> {
        self.data
            .lock()
            .ok()
            .map(|data| data.host.clone())
            .filter(|host| !host.is_empty())
    }

    pub fn set_api(&self, host: String, key: &str) -> Result<(), String> {
        self.keyring_entry()?
            .set_password(key)
            .map_err(|error| format!("无法安全保存 API Key：{error}"))?;
        let mut data = self.data.lock().map_err(|_| "设置存储已锁定。")?;
        data.host = host;
        self.save_locked(&data)
    }

    pub fn settings(&self) -> Settings {
        self.data
            .lock()
            .map(|data| data.settings.clone())
            .unwrap_or_default()
    }

    pub fn update_settings(
        &self,
        auto_locate: Option<bool>,
        use_ip_fallback: Option<bool>,
    ) -> Result<Settings, String> {
        let mut data = self.data.lock().map_err(|_| "设置存储已锁定。")?;
        if let Some(value) = auto_locate {
            data.settings.auto_locate = value;
        }
        if let Some(value) = use_ip_fallback {
            data.settings.use_ip_fallback = value;
        }
        let settings = data.settings.clone();
        self.save_locked(&data)?;
        Ok(settings)
    }

    pub fn app_state(&self) -> AppState {
        let data = self.data.lock().ok();
        let cities = data
            .as_ref()
            .map(|data| data.cities.clone())
            .unwrap_or_default();
        let selected_id = data
            .as_ref()
            .map(|data| data.selected_city_id.clone())
            .unwrap_or_default();
        let settings = data
            .as_ref()
            .map(|data| data.settings.clone())
            .unwrap_or_default();
        let host = data
            .as_ref()
            .map(|data| data.host.clone())
            .unwrap_or_default();
        AppState {
            configured: !host.is_empty() && self.api_key().is_ok(),
            host,
            settings,
            selected_city: cities.iter().find(|city| city.id == selected_id).cloned(),
            cities,
        }
    }

    pub fn upsert_city(&self, mut city: City, select: bool) -> Result<AppState, String> {
        city.added_at = if city.added_at == 0 {
            now_millis()
        } else {
            city.added_at
        };
        let mut data = self.data.lock().map_err(|_| "城市存储已锁定。")?;
        if let Some(existing) = data.cities.iter_mut().find(|item| item.id == city.id) {
            let added_at = existing.added_at;
            *existing = city.clone();
            existing.added_at = added_at;
        } else {
            data.cities.push(city.clone());
        }
        if select {
            data.selected_city_id = city.id;
        }
        self.save_locked(&data)?;
        drop(data);
        Ok(self.app_state())
    }

    pub fn select_city(&self, id: String) -> Result<AppState, String> {
        let mut data = self.data.lock().map_err(|_| "城市存储已锁定。")?;
        if !data.cities.iter().any(|city| city.id == id) {
            return Err("没有找到该城市。".to_string());
        }
        data.selected_city_id = id;
        self.save_locked(&data)?;
        drop(data);
        Ok(self.app_state())
    }

    pub fn remove_city(&self, id: String) -> Result<AppState, String> {
        let mut data = self.data.lock().map_err(|_| "城市存储已锁定。")?;
        data.cities.retain(|city| city.id != id);
        data.cache.remove(&id);
        if data.selected_city_id == id {
            data.selected_city_id = data.cities.first().map(|city| city.id.clone()).unwrap_or_default();
        }
        self.save_locked(&data)?;
        drop(data);
        Ok(self.app_state())
    }

    pub fn cached_weather(&self, city_id: &str) -> Option<(i64, WeatherData)> {
        self.data.lock().ok().and_then(|data| {
            data.cache
                .get(city_id)
                .map(|cached| (cached.saved_at, cached.weather.clone()))
        })
    }

    pub fn set_cached_weather(&self, city_id: String, weather: WeatherData) -> Result<(), String> {
        let mut data = self.data.lock().map_err(|_| "天气缓存已锁定。")?;
        data.cache.insert(
            city_id,
            CachedWeather {
                saved_at: now_millis(),
                weather,
            },
        );
        self.save_locked(&data)
    }

    pub fn clear_cache(&self) -> Result<(), String> {
        let mut data = self.data.lock().map_err(|_| "天气缓存已锁定。")?;
        data.cache.clear();
        self.save_locked(&data)
    }
}
