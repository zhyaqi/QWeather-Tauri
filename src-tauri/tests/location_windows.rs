#![cfg(windows)]
#![allow(dead_code)]

#[path = "../src/models.rs"]
mod models;

#[path = "../src/location.rs"]
mod location;

#[tokio::test]
async fn windows_location_returns_valid_coordinates() {
    let point = location::detect_location(false)
        .await
        .expect("Windows location should be available with permission");
    assert!(point.latitude >= -90.0 && point.latitude <= 90.0);
    assert!(point.longitude >= -180.0 && point.longitude <= 180.0);
    assert_eq!(point.source, "windows");
}
