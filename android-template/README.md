# Android 打包模板

把一份 HTML 页面包成一个本地 APK（WebView 外壳）。

## 用法

```bash
cd /root/workspace/android-template
bash pack-html.sh ../home.html 我的工具 com.example.mytool
```

参数：

- 第 1 个：HTML 文件路径
- 第 2 个：应用名（显示在桌面图标下）
- 第 3 个：应用 ID（每个 app 唯一，改它才能装两个不同 app）

生成结果：`/sdcard/Download/DSH-Go/<应用名>.apk`

## 手动构建

```bash
cd /root/workspace/android-template
export ANDROID_HOME=/opt/android-sdk
gradle :app:assembleDebug --console=plain
```

APK 在 `app/build/outputs/apk/debug/app-debug.apk`。

## 环境说明

- SDK：`/opt/android-sdk`（platform android-35、build-tools 35.0.0）
- Gradle：`/usr/local/bin/gradle`（8.9），AGP 8.7.3
- 本机是 arm64，官方 aapt2 是 x86_64：已用 qemu 包装，路径 `/opt/aapt2-qemu/aapt2`，
  在 `gradle.properties` 里用 `android.aapt2FromMavenOverride` 指过去。
- 模板默认 `applicationId com.example.webtool`，每次打包前会按参数改写。
- 这个方式仍是 WebView 渲染，性能问题和浏览器里一样；要真正原生界面需要另写原生代码。
