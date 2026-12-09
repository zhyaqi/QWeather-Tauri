mod location;
mod models;
mod qweather;
mod store;

use std::sync::Mutex;

use models::{
    AppState, City, LocationResult, SaveSettingsInput, WeatherEnvelope,
};
use qweather::QWeatherClient;
use store::AppStore;
use tauri::{Manager, State};

const CACHE_TTL_MS: i64 = 10 * 60 * 1000;

struct RuntimeState {
    store: Mutex<Option<AppStore>>,
}

fn with_store<T>(
    state: &State<'_, RuntimeState>,
    f: impl FnOnce(&AppStore) -> Result<T, String>,
) -> Result<T, String> {
    let guard = state
        .store
        .lock()
        .map_err(|_| "应用设置尚未初始化。".to_string())?;
    let store = guard
        .as_ref()
        .ok_or_else(|| "应用设置尚未初始化。".to_string())?;
    f(store)
}

#[tauri::command]
fn bootstrap(state: State<'_, RuntimeState>) -> Result<AppState, String> {
    with_store(&state, |store| Ok(store.app_state()))
}

#[tauri::command]
async fn save_settings(
    state: State<'_, RuntimeState>,
    input: SaveSettingsInput,
) -> Result<AppState, String> {
    let existing_key = with_store(&state, |store| Ok(store.api_key().ok()))?.unwrap_or_default();
    let key = if input.key.trim().is_empty() {
        existing_key
    } else {
        input.key.trim().to_string()
    };
    let client = QWeatherClient::new(&input.host, &key)?;
    client.validate().await?;
    with_store(&state, |store| {
        store.set_api(
            client_host(&input.host)?,
            &key,
        )?;
        store.update_settings(input.auto_locate, input.use_ip_fallback)?;
        Ok(store.app_state())
    })
}

fn client_host(input: &str) -> Result<String, String> {
    let raw = input.trim();
    let without_scheme = raw
        .trim_start_matches("https://")
        .trim_start_matches("http://");
    let host = without_scheme
        .split(['/', '?', '#'])
        .next()
        .unwrap_or_default()
        .trim()
        .to_ascii_lowercase();
    if host.contains('.')
        && host
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '.' | '-'))
    {
        Ok(host)
    } else {
        Err("API Host 应类似 abcxyz.qweatherapi.com。".to_string())
    }
}

#[tauri::command]
async fn search_cities(
    state: State<'_, RuntimeState>,
    query: String,
) -> Result<Vec<City>, String> {
    if query.trim().is_empty() {
        return Ok(Vec::new());
    }
    let (host, key) = with_store(&state, |store| {
        Ok((
            store.host().ok_or_else(|| "请先配置 QWeather API。".to_string())?,
            store.api_key()?,
        ))
    })?;
    QWeatherClient::new(&host, &key)?.search(&query, 12).await
}

#[tauri::command]
fn add_city(state: State<'_, RuntimeState>, city: City) -> Result<AppState, String> {
    with_store(&state, |store| store.upsert_city(city, true))
}

#[tauri::command]
fn select_city(state: State<'_, RuntimeState>, city_id: String) -> Result<AppState, String> {
    with_store(&state, |store| store.select_city(city_id))
}

#[tauri::command]
fn remove_city(state: State<'_, RuntimeState>, city_id: String) -> Result<AppState, String> {
    with_store(&state, |store| store.remove_city(city_id))
}

#[tauri::command]
async fn get_weather(
    state: State<'_, RuntimeState>,
    city_id: String,
    force: bool,
) -> Result<WeatherEnvelope, String> {
    let (city, host, key, cached, configured) = with_store(&state, |store| {
        let app_state = store.app_state();
        let city = app_state
            .cities
            .iter()
            .find(|city| city.id == city_id)
            .cloned()
            .ok_or_else(|| "请先选择一座城市。".to_string())?;
        Ok((
            city,
            store.host().unwrap_or_default(),
            store.api_key()?,
            store.cached_weather(&city_id),
            store.configured(),
        ))
    })?;
    if !configured {
        return Err("请先配置 QWeather API。".to_string());
    }
    if !force {
        if let Some((saved_at, weather)) = cached.clone() {
            if crate::models::now_millis() - saved_at < CACHE_TTL_MS {
                return Ok(WeatherEnvelope {
                    weather,
                    stale: false,
                    cached: true,
                    error: None,
                });
            }
        }
    }
    match QWeatherClient::new(&host, &key)?.weather(&city).await {
        Ok(weather) => {
            with_store(&state, |store| {
                store.set_cached_weather(city.id.clone(), weather.clone())
            })?;
            Ok(WeatherEnvelope {
                weather,
                stale: false,
                cached: false,
                error: None,
            })
        }
        Err(error) => {
            if let Some((_, weather)) = cached {
                Ok(WeatherEnvelope {
                    weather,
                    stale: true,
                    cached: true,
                    error: Some(error),
                })
            } else {
                Err(error)
            }
        }
    }
}

#[tauri::command]
async fn detect_location(state: State<'_, RuntimeState>) -> Result<LocationResult, String> {
    let (host, key, use_ip_fallback, configured) = with_store(&state, |store| {
        let settings = store.settings();
        Ok((
            store.host().unwrap_or_default(),
            store.api_key()?,
            settings.use_ip_fallback,
            store.configured(),
        ))
    })?;
    if !configured {
        return Err("请先配置 QWeather API。".to_string());
    }
    let point = location::detect_location(use_ip_fallback).await?;
    let city = QWeatherClient::new(&host, &key)?
        .resolve_coordinates(point.latitude, point.longitude)
        .await?;
    let app_state = with_store(&state, |store| store.upsert_city(city.clone(), true))?;
    Ok(LocationResult {
        state: app_state,
        city,
        source: point.source,
        accuracy: point.accuracy,
    })
}

#[tauri::command]
fn clear_cache(state: State<'_, RuntimeState>) -> Result<(), String> {
    with_store(&state, |store| store.clear_cache())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(RuntimeState {
            store: Mutex::new(None),
        })
        .setup(|app| {
            let app_data_dir = app.path().app_data_dir()?;
            let store = AppStore::load(&app_data_dir)?;
            let runtime = app.state::<RuntimeState>();
            *runtime
                .store
                .lock()
                .map_err(|_| "无法初始化应用设置。")? = Some(store);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            bootstrap,
            save_settings,
            search_cities,
            add_city,
            select_city,
            remove_city,
            get_weather,
            detect_location,
            clear_cache
        ])
        .run(tauri::generate_context!())
        .expect("error while running QWeather");
}
