# Android 配置说明

## AndroidManifest.xml 需要添加的权限

在 `android/app/src/main/AndroidManifest.xml` 的 `<manifest>` 标签内添加：

```xml
<!-- BLE 蓝牙权限 -->
<uses-permission android:name="android.permission.BLUETOOTH"/>
<uses-permission android:name="android.permission.BLUETOOTH_ADMIN"/>
<uses-permission android:name="android.permission.BLUETOOTH_SCAN"
    android:usesPermissionFlags="neverForLocation" />
<uses-permission android:name="android.permission.BLUETOOTH_CONNECT"/>
<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION"/>
<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION"/>

<!-- 网络权限 -->
<uses-permission android:name="android.permission.INTERNET"/>

<!-- 振动权限 -->
<uses-permission android:name="android.permission.VIBRATE"/>

<!-- 麦克风权限（语音输入用） -->
<uses-permission android:name="android.permission.RECORD_AUDIO"/>

<!-- 前台服务（后台录音保持） -->
<uses-permission android:name="android.permission.FOREGROUND_SERVICE"/>
<uses-permission android:name="android.permission.FOREGROUND_SERVICE_MICROPHONE"/>
```

## build.gradle 配置

在 `android/app/build.gradle` 中确保：

```groovy
android {
    compileSdkVersion 34

    defaultConfig {
        minSdkVersion 21  // BLE 需要 API 21+
        targetSdkVersion 34
    }
}
```

## iOS Info.plist 需要添加的权限描述

在 `ios/Runner/Info.plist` 的 `<dict>` 内添加：

```xml
<!-- 蓝牙 -->
<key>NSBluetoothAlwaysUsageDescription</key>
<string>PsyMonitor 需要蓝牙权限以连接智能监测设备</string>
<key>NSBluetoothPeripheralUsageDescription</key>
<string>PsyMonitor 需要蓝牙权限以连接智能监测设备</string>

<!-- 麦克风 -->
<key>NSMicrophoneUsageDescription</key>
<string>PsyMonitor 需要麦克风权限以进行语音输入</string>

<!-- 定位（BLE扫描需要） -->
<key>NSLocationWhenInUseUsageDescription</key>
<string>PsyMonitor 需要位置权限以扫描蓝牙设备</string>
```

## 初始化 Flutter 项目步骤

```bash
# 1. 创建 Flutter 项目（如果从零开始）
flutter create --org com.psymonitor psy_monitor

# 2. 将 lib/ 目录覆盖到新项目
cp -r flutter_app/lib/ psy_monitor/lib/

# 3. 将 pubspec.yaml 覆盖
cp flutter_app/pubspec.yaml psy_monitor/

# 4. 安装依赖
cd psy_monitor && flutter pub get

# 5. 按上述说明修改 AndroidManifest.xml 和 Info.plist

# 6. 运行
flutter run
```
