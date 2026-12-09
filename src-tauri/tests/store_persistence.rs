#![allow(dead_code)]

use std::fs;

#[path = "../src/models.rs"]
mod models;

#[path = "../src/store.rs"]
mod store;

#[test]
fn persists_settings_across_store_reloads() {
    let directory = std::env::temp_dir().join(format!(
        "qweather-store-test-{}-{}",
        std::process::id(),
        crate::models::now_millis()
    ));
    let store = store::AppStore::load(&directory).expect("store should initialize");
    store
        .update_settings(Some(false), Some(false))
        .expect("settings should save");
    drop(store);

    let reloaded = store::AppStore::load(&directory).expect("store should reload");
    let settings = reloaded.settings();
    assert!(!settings.auto_locate);
    assert!(!settings.use_ip_fallback);

    fs::remove_dir_all(directory).expect("temporary test directory should be removable");
}
