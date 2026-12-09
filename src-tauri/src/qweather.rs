use std::time::Duration;

use chrono::{DateTime, FixedOffset, NaiveDateTime};
use reqwest::{Client, StatusCode};
use serde_json::Value;
use url::Url;

use crate::models::{City, CurrentWeather, ForecastDay, WeatherData};

pub struct QWeatherClient {
    client: Client,
    host: String,
    key: String,
}

impl QWeatherClient {
    pub fn new(host: &str, key: &str) -> Result<Self, String> {
        let host = normalize_host(host)?;
        if key.trim().is_empty() {
            return Err("请填写 QWeather API Key。".to_string());
        }
        let client = Client::builder()
            .timeout(Duration::from_secs(18))
            .user_agent("QWeather-Tauri/1.0")
            .build()
            .map_err(|error| error.to_string())?;
        Ok(Self {
            client,
            host,
            key: key.trim().to_string(),
        })
    }

    async fn request(
        &self,
        path: &str,
        query: &[(&str, &str)],
    ) -> Result<Value, String> {
        let mut url = Url::parse(&format!("https://{}{}", self.host, path))
            .map_err(|_| "QWeather API Host 格式不正确。".to_string())?;
        {
            let mut pairs = url.query_pairs_mut();
            for (name, value) in query {
                pairs.append_pair(name, value);
            }
        }

        let response = self
            .client
            .get(url)
            .header("X-QW-Api-Key", &self.key)
            .header("Accept", "application/json")
            .send()
            .await
            .map_err(|error| {
                if error.is_timeout() {
                    "连接 QWeather 超时，请检查网络。".to_string()
                } else {
                    format!("无法连接 QWeather：{error}")
                }
            })?;
        let status = response.status();
        let text = response
            .text()
            .await
            .map_err(|error| format!("读取 QWeather 响应失败：{error}"))?;
        let value: Value = serde_json::from_str(&text)
            .map_err(|_| format!("QWeather 返回了无法识别的数据（HTTP {}）。", status.as_u16()))?;
        let code = value
            .get("code")
            .and_then(Value::as_str)
            .unwrap_or_default();
        if !status.is_success() || (!code.is_empty() && code != "200") {
            return Err(error_message(code, status));
        }
        Ok(value)
    }

    pub async fn validate(&self) -> Result<(), String> {
        let cities = self.search("北京", 1).await?;
        if cities.is_empty() {
            return Err("API 可以连接，但城市搜索没有返回结果。".to_string());
        }
        Ok(())
    }

    pub async fn search(&self, query: &str, limit: usize) -> Result<Vec<City>, String> {
        let limit = limit.clamp(1, 20).to_string();
        let value = self
            .request(
                "/geo/v2/city/lookup",
                &[
                    ("location", query.trim()),
                    ("number", &limit),
                    ("lang", "zh"),
                ],
            )
            .await?;
        let cities = value
            .get("location")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .map(|item| City::from_lookup(item, "manual"))
            .filter(|city| !city.id.is_empty() && !city.name.is_empty())
            .collect();
        Ok(cities)
    }

    pub async fn resolve_coordinates(
        &self,
        lat: f64,
        lon: f64,
    ) -> Result<City, String> {
        let query = format!("{lon:.2},{lat:.2}");
        if let Ok(mut cities) = self.search(&query, 1).await {
            if let Some(mut city) = cities.pop() {
                city.source = "location".to_string();
                city.added_at = crate::models::now_millis();
                return Ok(city);
            }
        }
        Ok(City::coordinate(
            format!("geo:{lat:.2}:{lon:.2}"),
            "当前位置".to_string(),
            lat,
            lon,
        ))
    }

    pub async fn weather(&self, city: &City) -> Result<WeatherData, String> {
        let lat: f64 = city
            .lat
            .parse()
            .map_err(|_| "城市纬度无效，请重新选择城市。".to_string())?;
        let lon: f64 = city
            .lon
            .parse()
            .map_err(|_| "城市经度无效，请重新选择城市。".to_string())?;
        let current_path = format!("/weather/v1/current/{lat:.2}/{lon:.2}");
        let daily_path = format!("/weather/v1/daily/{lat:.2}/{lon:.2}");
        let (current, daily) = tokio::join!(
            self.request(&current_path, &[("localTime", "true"), ("lang", "zh")]),
            self.request(&daily_path, &[("days", "7"), ("localTime", "true"), ("lang", "zh")])
        );
        let current = current?;
        let daily = daily?;
        let fetched_at = crate::models::now_millis();
        Ok(WeatherData {
            cache_version: 1,
            city_id: city.id.clone(),
            current: parse_current(&current, fetched_at),
            daily: parse_daily(&daily, &city.utc_offset),
        })
    }
}

fn normalize_host(input: &str) -> Result<String, String> {
    let raw = input.trim();
    if raw.is_empty() {
        return Err("请填写 QWeather API Host。".to_string());
    }
    let without_scheme = raw
        .trim_start_matches("https://")
        .trim_start_matches("http://");
    let host = without_scheme
        .split(['/', '?', '#'])
        .next()
        .unwrap_or_default()
        .trim()
        .to_ascii_lowercase();
    let valid = host.contains('.')
        && host
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '.' | '-'));
    if !valid {
        return Err("API Host 应类似 abcxyz.qweatherapi.com。".to_string());
    }
    if host.starts_with("localhost")
        || host.starts_with("127.")
        || host.starts_with("10.")
        || host.starts_with("192.168.")
    {
        return Err("API Host 不能使用本机或局域网地址。".to_string());
    }
    Ok(host)
}

fn error_message(code: &str, status: StatusCode) -> String {
    match code {
        "204" => "该位置暂无可用的天气数据。".to_string(),
        "400" => "请求参数有误，请检查城市或 API 配置。".to_string(),
        "401" => "认证失败，请检查 API Host 和 API Key。".to_string(),
        "402" => "QWeather 免费额度已用完，请查看控制台用量。".to_string(),
        "403" => "当前 QWeather 项目无权访问此接口。".to_string(),
        "404" => "未找到城市或接口，请检查 API Host。".to_string(),
        "429" => "请求过于频繁，请稍后再刷新。".to_string(),
        "" if status == StatusCode::UNAUTHORIZED => {
            "认证失败，请检查 API Host 和 API Key。".to_string()
        }
        "" if status.is_server_error() => "QWeather 服务暂时不可用，请稍后重试。".to_string(),
        "" => format!("QWeather 请求失败（HTTP {}）。", status.as_u16()),
        _ => format!("QWeather 返回错误：{code}"),
    }
}

fn value_number(value: Option<&Value>) -> Option<f64> {
    value.and_then(|item| {
        item.as_f64()
            .or_else(|| item.get("value").and_then(Value::as_f64))
            .or_else(|| item.as_str().and_then(|text| text.parse().ok()))
    })
}

fn at<'a>(value: &'a Value, key: &str) -> Option<&'a Value> {
    value.get(key)
}

fn string_at(value: &Value, key: &str) -> String {
    value
        .get(key)
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_string()
}

fn percent(value: Option<&Value>) -> Option<f64> {
    value_number(value).map(|number| {
        if number <= 1.0 {
            (number * 100.0 * 10.0).round() / 10.0
        } else {
            number
        }
    })
}

fn rounded(value: Option<f64>) -> Option<f64> {
    value.map(|number| number.round())
}

pub fn parse_current(raw: &Value, fetched_at: i64) -> CurrentWeather {
    let data = raw.get("now").unwrap_or(raw);
    let condition = data.get("condition").unwrap_or(data);
    let code = string_at(condition, "code");
    let code_or_icon = if code.is_empty() {
        string_at(data, "icon")
    } else {
        code
    };
    let text = {
        let value = string_at(condition, "text");
        if value.is_empty() {
            string_at(data, "text")
        } else {
            value
        }
    };
    let wind = data.get("wind");
    let direction = wind
        .and_then(|value| value.get("direction"))
        .and_then(|value| value.get("compass"))
        .and_then(Value::as_str)
        .map(compass_to_chinese)
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| string_at(data, "windDir"));
    let visibility = value_number(at(data, "visibility")).map(|meters| {
        let unit = at(data, "visibility")
            .and_then(|value| value.get("unit"))
            .and_then(Value::as_str)
            .unwrap_or("m");
        if unit.eq_ignore_ascii_case("km") {
            (meters * 10.0).round() / 10.0
        } else {
            (meters / 100.0).round() / 10.0
        }
    });
    CurrentWeather {
        fetched_at,
        temperature: rounded(value_number(
            at(data, "temperature").or_else(|| at(data, "temp")),
        )),
        feels_like: rounded(value_number(
            at(data, "feelsLike").or_else(|| at(data, "temp")),
        )),
        text: if text.is_empty() {
            "未知".to_string()
        } else {
            text.clone()
        },
        code: code_or_icon.clone(),
        kind: weather_kind(&code_or_icon, &text),
        humidity: percent(at(data, "humidity")),
        cloud_cover: percent(at(data, "cloudCover")),
        pressure: rounded(value_number(at(data, "pressure"))),
        visibility_km: visibility,
        wind_direction: direction,
        wind_scale: value_number(wind.and_then(|value| value.get("scale")))
            .or_else(|| value_number(at(data, "windScale"))),
        wind_speed: value_number(
            wind.and_then(|value| value.get("speed"))
                .or_else(|| at(data, "windSpeed")),
        ),
        precipitation: value_number(
            data.get("precipitation")
                .and_then(|value| value.get("amount"))
                .or_else(|| at(data, "precip")),
        ),
    }
}

pub fn parse_daily(raw: &Value, utc_offset: &str) -> Vec<ForecastDay> {
    let rows = raw
        .get("days")
        .or_else(|| raw.get("daily"))
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    rows.iter()
        .take(10)
        .filter_map(|row| {
            let day = row.get("daytime").unwrap_or(row);
            let night = row.get("nighttime").unwrap_or(&Value::Null);
            let condition = day.get("condition").unwrap_or(day);
            let code = {
                let new_code = string_at(condition, "code");
                if new_code.is_empty() {
                    string_at(row, "iconDay")
                } else {
                    new_code
                }
            };
            let text = {
                let new_text = string_at(condition, "text");
                if new_text.is_empty() {
                    string_at(row, "textDay")
                } else {
                    new_text
                }
            };
            let date = {
                let legacy = string_at(row, "fxDate");
                if legacy.is_empty() {
                    date_in_offset(&string_at(row, "forecastStartTime"), utc_offset)
                } else {
                    legacy
                }
            };
            let max = rounded(value_number(
                at(row, "temperatureMax").or_else(|| at(row, "tempMax")),
            ));
            let min = rounded(value_number(
                at(row, "temperatureMin").or_else(|| at(row, "tempMin")),
            ));
            if date.is_empty() || max.is_none() || min.is_none() {
                return None;
            }
            let probability = percent(
                day.get("precipitation")
                    .and_then(|value| value.get("probability"))
                    .or_else(|| at(row, "precipProbability")),
            );
            Some(ForecastDay {
                date,
                max,
                min,
                text: if text.is_empty() {
                    "未知".to_string()
                } else {
                    text.clone()
                },
                text_night: {
                    let value = string_at(
                        night.get("condition").unwrap_or(night),
                        "text",
                    );
                    if value.is_empty() {
                        string_at(row, "textNight")
                    } else {
                        value
                    }
                },
                code: code.clone(),
                kind: weather_kind(&code, &text),
                precipitation_probability: probability,
                precipitation: value_number(
                    day.get("precipitation")
                        .and_then(|value| value.get("amount"))
                        .or_else(|| at(row, "precip")),
                ),
                uv_index: value_number(
                    at(row, "uvIndexMax").or_else(|| at(row, "uvIndex")),
                ),
                sunrise: row
                    .get("astro")
                    .map(|value| string_at(value, "sunrise"))
                    .unwrap_or_default(),
                sunset: row
                    .get("astro")
                    .map(|value| string_at(value, "sunset"))
                    .unwrap_or_default(),
            })
        })
        .collect()
}

fn date_in_offset(timestamp: &str, offset: &str) -> String {
    let Some(date) = parse_timestamp(timestamp) else {
        return timestamp.chars().take(10).collect();
    };
    let Some(offset) = parse_offset(offset) else {
        return date.format("%Y-%m-%d").to_string();
    };
    date.with_timezone(&offset).format("%Y-%m-%d").to_string()
}

fn parse_timestamp(value: &str) -> Option<DateTime<FixedOffset>> {
    if let Some(utc_value) = value.strip_suffix('Z') {
        for format in ["%Y-%m-%dT%H:%M", "%Y-%m-%dT%H:%M:%S"] {
            if let Ok(date) = NaiveDateTime::parse_from_str(utc_value, format) {
                return Some(date.and_utc().fixed_offset());
            }
        }
    }
    DateTime::parse_from_rfc3339(value).ok().or_else(|| {
        ["%Y-%m-%dT%H:%M%:z", "%Y-%m-%dT%H:%M:%S%:z"]
            .into_iter()
            .find_map(|format| DateTime::parse_from_str(value, format).ok())
    })
}

fn parse_offset(value: &str) -> Option<FixedOffset> {
    let bytes = value.as_bytes();
    if bytes.len() < 5 {
        return None;
    }
    let sign = if bytes[0] == b'-' { -1 } else { 1 };
    let hours: i32 = value.get(1..3)?.parse().ok()?;
    let minutes: i32 = value.get(4..6).or_else(|| value.get(3..5))?.parse().ok()?;
    FixedOffset::east_opt(sign * (hours * 3600 + minutes * 60))
}

fn compass_to_chinese(compass: &str) -> String {
    match compass.to_ascii_lowercase().as_str() {
        "n" => "北风",
        "nne" => "北东北风",
        "ne" => "东北风",
        "ene" => "东东北风",
        "e" => "东风",
        "ese" => "东东南风",
        "se" => "东南风",
        "sse" => "南东南风",
        "s" => "南风",
        "ssw" => "南西南风",
        "sw" => "西南风",
        "wsw" => "西西南风",
        "w" => "西风",
        "wnw" => "西西北风",
        "nw" => "西北风",
        "nnw" => "北西北风",
        _ => "风向不定",
    }
    .to_string()
}

fn weather_kind(code: &str, text: &str) -> String {
    let numeric: u32 = code.parse().unwrap_or(0);
    let value = match numeric {
        150..=153 | 302..=304 => "thunder",
        300..=318 | 350..=351 | 399 => "rain",
        400..=410 | 456..=457 | 499 => "snow",
        500..=515 => "fog",
        100..=103 if text.contains('晴') => "clear",
        100..=104 => "partly",
        105..=127 => "cloudy",
        _ if text.contains('雷') => "thunder",
        _ if text.contains('雨') => "rain",
        _ if text.contains('雪') || text.contains("冰雹") => "snow",
        _ if text.contains('雾') || text.contains('霾') => "fog",
        _ if text.contains('晴') => "clear",
        _ if text.contains('云') => "partly",
        _ => "cloudy",
    };
    value.to_string()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn normalizes_host() {
        assert_eq!(
            normalize_host("https://abcxyz.qweatherapi.com/path").unwrap(),
            "abcxyz.qweatherapi.com"
        );
        assert!(normalize_host("localhost:8080").is_err());
    }

    #[test]
    fn parses_new_current_response() {
        let value = json!({
            "condition": {"text": "小雨", "code": "305"},
            "temperature": {"value": 18.7, "unit": "°C"},
            "feelsLike": {"value": 17.2, "unit": "°C"},
            "humidity": 0.72,
            "wind": {
                "direction": {"compass": "se"},
                "speed": {"value": 3.1, "unit": "m/s"},
                "scale": 2
            },
            "pressure": {"value": 1012.1, "unit": "hPa"},
            "visibility": {"value": 12000, "unit": "m"}
        });
        let current = parse_current(&value, 999);
        assert_eq!(current.temperature, Some(19.0));
        assert_eq!(current.feels_like, Some(17.0));
        assert_eq!(current.humidity, Some(72.0));
        assert_eq!(current.visibility_km, Some(12.0));
        assert_eq!(current.wind_direction, "东南风");
        assert_eq!(current.kind, "rain");
        assert_eq!(current.fetched_at, 999);
    }

    #[test]
    fn parses_daily_and_local_date() {
        assert_eq!(
            parse_offset("+08:00"),
            FixedOffset::east_opt(8 * 3600)
        );
        assert_eq!(
            date_in_offset("2024-08-10T22:00Z", "+08:00"),
            "2024-08-11"
        );
        let value = json!({
            "days": [{
                "forecastStartTime": "2024-08-10T22:00Z",
                "temperatureMax": {"value": 29.94, "unit": "°C"},
                "temperatureMin": {"value": 20.12, "unit": "°C"},
                "uvIndexMax": 6,
                "daytime": {
                    "condition": {"text": "晴间多云", "code": "103"},
                    "precipitation": {"probability": 0.64}
                },
                "nighttime": {"condition": {"text": "晴", "code": "150"}},
                "astro": {"sunrise": "2024-08-11T04:22Z", "sunset": "2024-08-11T19:34Z"}
            }]
        });
        let days = parse_daily(&value, "+08:00");
        assert_eq!(days.len(), 1);
        assert_eq!(days[0].date, "2024-08-11");
        assert_eq!(days[0].max, Some(30.0));
        assert_eq!(days[0].min, Some(20.0));
        assert_eq!(days[0].precipitation_probability, Some(64.0));
        assert_eq!(days[0].kind, "clear");
    }
}
