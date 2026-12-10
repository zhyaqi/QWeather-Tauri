# Q天气

基于 **Tauri 2 + React + Rust** 的 Windows 11 天气应用。与“墨天气”使用完全独立的视觉与窗口结构，采用冷蓝天空、雾白玻璃卡片和横向预报布局。

![Q天气界面](docs/screenshot.png)

## 功能

- 自动获取 Windows 位置，失败时可回退至 IP 近似定位
- 搜索城市名称、Location ID 或“经度,纬度”并手动添加
- 当前天气、体感温度、湿度、风力、气压、能见度和今日光照
- 未来 7 天逐日预报、温度区间和降水概率
- 多城市切换、删除、天气缓存和离线回退
- 使用和风天气 QWeather 新版免费 Web API
- API Key 存入 Windows 凭据管理器，不进入前端或项目文件
- Rust 后端直接请求 QWeather，避免前端暴露凭据

## 安装与使用

推荐使用安装版：

- `release/Q天气-Setup-1.0.0-x64.exe`

免安装版解压后可直接运行：

- `release/Q天气-Portable-1.0.0-x64.zip`

首次启动时：

1. 登录 [QWeather 控制台](https://console.qweather.com/)。
2. 创建项目与 API Key。
3. 复制项目专属 API Host，例如 `abcxyz.qweatherapi.com`。
4. 在应用中填写 API Host 和 API Key。
5. 保存后使用 Windows 定位，或手动搜索城市。

## 开发

环境要求：

- Node.js 22+
- Rust 1.90+
- Windows WebView2 Runtime（Windows 11 默认已安装）
- Windows C/C++ 构建工具链

```powershell
npm install
npm run tauri dev
```

运行全部检查：

```powershell
npm test
```

构建 NSIS 安装包：

```powershell
npm run build
```

Tauri 原始构建产物位于：

```text
src-tauri/target/release/
src-tauri/target/release/bundle/nsis/
```

## 技术结构

```text
src/
  App.tsx                 主界面与交互流程
  api.ts                  Tauri invoke 封装和浏览器预览数据
  components/             天气图形、城市抽屉、设置抽屉、标题栏
src-tauri/src/
  lib.rs                  Tauri 2 命令与运行时
  qweather.rs             QWeather 请求和响应标准化
  location.rs             Windows WinRT 定位与 IP 回退
  store.rs                城市、设置和缓存持久化
  models.rs               前后端共享数据结构
src-tauri/capabilities/   Tauri 2 权限配置
```

## 隐私

- API Key 通过 `keyring` 写入 Windows 凭据管理器。
- 当前位置只在启动、点击定位或打开城市管理时请求。
- 经纬度仅发送给 QWeather，用于反查城市与获取天气。
- IP 近似定位可以在设置中关闭。
- 天气数据由和风天气 QWeather 提供。

## 开源协议

本项目使用 [MIT License](LICENSE)。你可以自由使用、修改、分发和商业使用本项目，但需要保留原版权声明和许可证文本。

安装包未进行商业代码签名，Windows SmartScreen 可能显示“未知发布者”。
