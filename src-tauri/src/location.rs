use std::time::Duration;

use reqwest::Client;

use crate::models::GeoPoint;

#[cfg(windows)]
async fn windows_location() -> Result<GeoPoint, String> {
    use windows::Devices::Geolocation::{
        GeolocationAccessStatus, Geolocator, PositionAccuracy,
    };
    use windows::Foundation::TimeSpan;

    let access = Geolocator::RequestAccessAsync()
        .map_err(|error| error.message())?
        .await
        .map_err(|error| error.message())?;
    if access != GeolocationAccessStatus::Allowed {
        return Err("Windows 定位权限未开启。请在“设置 > 隐私和安全性 > 位置”中允许桌面应用访问位置。".to_string());
    }

    let locator = Geolocator::new().map_err(|error| error.message())?;
    locator
        .SetDesiredAccuracy(PositionAccuracy::High)
        .map_err(|error| error.message())?;
    let maximum_age = TimeSpan {
        Duration: 5 * 60 * 10_000_000,
    };
    let timeout = TimeSpan {
        Duration: 15 * 10_000_000,
    };
    let position = locator
        .GetGeopositionAsyncWithAgeAndTimeout(maximum_age, timeout)
        .map_err(|error| error.message())?
        .await
        .map_err(|error| error.message())?;
    let coordinate = position.Coordinate().map_err(|error| error.message())?;
    let accuracy = coordinate.Accuracy().ok();
    let point = coordinate
        .Point()
        .map_err(|error| error.message())?
        .Position()
        .map_err(|error| error.message())?;
    Ok(GeoPoint {
        latitude: point.Latitude,
        longitude: point.Longitude,
        accuracy,
        source: "windows".to_string(),
    })
}

#[cfg(not(windows))]
async fn windows_location() -> Result<GeoPoint, String> {
    Err("Windows 定位仅在 Windows 上可用。".to_string())
}

async fn ip_location(client: &Client) -> Result<GeoPoint, String> {
    let providers = [
        (
            "https://ipwho.is/?lang=zh-CN",
            "latitude",
            "longitude",
        ),
        ("https://ipapi.co/json/", "latitude", "longitude"),
    ];
    for (url, lat_key, lon_key) in providers {
        let response = client
            .get(url)
            .header("Accept", "application/json")
            .timeout(Duration::from_secs(8))
            .send()
            .await;
        let Ok(response) = response else {
            continue;
        };
        if !response.status().is_success() {
            continue;
        }
        let Ok(value) = response.json::<serde_json::Value>().await else {
            continue;
        };
        let latitude = value.get(lat_key).and_then(serde_json::Value::as_f64);
        let longitude = value.get(lon_key).and_then(serde_json::Value::as_f64);
        if let (Some(latitude), Some(longitude)) = (latitude, longitude) {
            return Ok(GeoPoint {
                latitude,
                longitude,
                accuracy: None,
                source: "ip".to_string(),
            });
        }
    }
    Err("无法通过网络获取近似位置。".to_string())
}

pub async fn detect_location(
    use_ip_fallback: bool,
) -> Result<GeoPoint, String> {
    match windows_location().await {
        Ok(point) => Ok(point),
        Err(windows_error) if !use_ip_fallback => Err(windows_error),
        Err(windows_error) => {
            let client = Client::builder()
                .user_agent("QWeather-Tauri/1.0")
                .build()
                .map_err(|error| error.to_string())?;
            ip_location(&client).await.map_err(|_| windows_error)
        }
    }
}
