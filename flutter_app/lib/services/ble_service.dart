import 'dart:async';
import 'dart:typed_data';
import 'package:flutter_blue_plus/flutter_blue_plus.dart';

/// BLE Service UUIDs matching XIAO nRF52840 Sense firmware
class BleUuids {
  static final serviceUuid = Guid('12345678-1234-5678-9abc-def012345678');
  static final audioStreamChar = Guid('12345678-1234-5678-9abc-def012345679');
  static final vibrationCtrlChar = Guid('12345678-1234-5678-9abc-def01234567a');
  static final deviceStatusChar = Guid('12345678-1234-5678-9abc-def01234567b');
  static final audioCtrlChar = Guid('12345678-1234-5678-9abc-def01234567c');
}

/// Vibration modes sent to XIAO nRF52840 Sense
class VibrationMode {
  static const int low = 0x01;   // 短振一次
  static const int medium = 0x02; // 连振两次
  static const int high = 0x03;   // 强振三次

  static int fromAlertLevel(String level) {
    switch (level) {
      case 'HIGH': return high;
      case 'MEDIUM': return medium;
      default: return low;
    }
  }
}

/// Device status parsed from BLE characteristic
class DeviceStatus {
  final int battery;
  final bool isRecording;
  final String firmwareVersion;

  DeviceStatus({required this.battery, required this.isRecording, required this.firmwareVersion});

  factory DeviceStatus.fromBytes(Uint8List data) {
    if (data.length < 5) return DeviceStatus(battery: 0, isRecording: false, firmwareVersion: '0.0.0');
    return DeviceStatus(
      battery: data[0],
      isRecording: data[1] == 1,
      firmwareVersion: '${data[2]}.${data[3]}.${data[4]}',
    );
  }
}

class BleService {
  BluetoothDevice? _device;
  BluetoothService? _psyService;
  BluetoothCharacteristic? _audioStreamChar;
  BluetoothCharacteristic? _vibrationCtrlChar;
  BluetoothCharacteristic? _deviceStatusChar;
  BluetoothCharacteristic? _audioCtrlChar;

  StreamSubscription? _audioSubscription;
  StreamSubscription? _statusSubscription;
  StreamSubscription? _connectionSubscription;

  final StreamController<Uint8List> _audioStreamController = StreamController.broadcast();
  final StreamController<DeviceStatus> _statusStreamController = StreamController.broadcast();
  final StreamController<bool> _connectionStreamController = StreamController.broadcast();

  Stream<Uint8List> get audioStream => _audioStreamController.stream;
  Stream<DeviceStatus> get statusStream => _statusStreamController.stream;
  Stream<bool> get connectionStream => _connectionStreamController.stream;

  bool get isConnected => _device != null;
  BluetoothDevice? get connectedDevice => _device;

  /// Scan for PsyMonitor necklace devices
  Future<List<ScanResult>> scan({Duration timeout = const Duration(seconds: 5)}) async {
    final results = <ScanResult>[];
    final completer = Completer<List<ScanResult>>();

    final subscription = FlutterBluePlus.scanResults.listen((scanResults) {
      for (final r in scanResults) {
        // Filter by service UUID or device name prefix
        final hasService = r.advertisementData.serviceUuids.any(
          (uuid) => uuid == BleUuids.serviceUuid,
        );
        final nameMatch = r.device.platformName.startsWith('PsyMonitor') ||
            r.device.platformName.startsWith('PSY-');
        if (hasService || nameMatch) {
          if (!results.any((x) => x.device.remoteId == r.device.remoteId)) {
            results.add(r);
          }
        }
      }
    });

    await FlutterBluePlus.startScan(
      timeout: timeout,
      withServices: [BleUuids.serviceUuid],
    );

    subscription.cancel();
    if (!completer.isCompleted) completer.complete(results);
    return completer.future;
  }

  /// Connect to a specific device
  Future<bool> connect(BluetoothDevice device) async {
    try {
      await device.connect(timeout: const Duration(seconds: 10));
      _device = device;

      // Discover services
      final services = await device.discoverServices();
      _psyService = services.firstWhere(
        (s) => s.serviceUuid == BleUuids.serviceUuid,
        orElse: () => throw Exception('PsyMonitor service not found'),
      );

      // Get characteristics
      for (final char in _psyService!.characteristics) {
        if (char.characteristicUuid == BleUuids.audioStreamChar) _audioStreamChar = char;
        if (char.characteristicUuid == BleUuids.vibrationCtrlChar) _vibrationCtrlChar = char;
        if (char.characteristicUuid == BleUuids.deviceStatusChar) _deviceStatusChar = char;
        if (char.characteristicUuid == BleUuids.audioCtrlChar) _audioCtrlChar = char;
      }

      // Subscribe to audio stream notifications
      if (_audioStreamChar != null) {
        await _audioStreamChar!.setNotifyValue(true);
        _audioSubscription = _audioStreamChar!.onValueReceived.listen((value) {
          _audioStreamController.add(Uint8List.fromList(value));
        });
      }

      // Subscribe to device status notifications
      if (_deviceStatusChar != null) {
        await _deviceStatusChar!.setNotifyValue(true);
        _statusSubscription = _deviceStatusChar!.onValueReceived.listen((value) {
          _statusStreamController.add(DeviceStatus.fromBytes(Uint8List.fromList(value)));
        });
      }

      // Monitor connection state
      _connectionSubscription = device.connectionState.listen((state) {
        final connected = state == BluetoothConnectionState.connected;
        _connectionStreamController.add(connected);
        if (!connected) {
          _device = null;
        }
      });

      _connectionStreamController.add(true);
      return true;
    } catch (e) {
      _device = null;
      return false;
    }
  }

  /// Start audio capture on the XIAO nRF52840 Sense
  Future<void> startAudioCapture() async {
    if (_audioCtrlChar == null) return;
    await _audioCtrlChar!.write([0x01]); // 0x01 = start
  }

  /// Stop audio capture on the XIAO nRF52840 Sense
  Future<void> stopAudioCapture() async {
    if (_audioCtrlChar == null) return;
    await _audioCtrlChar!.write([0x00]); // 0x00 = stop
  }

  /// Send vibration command to the necklace
  /// [mode] 0x01=LOW, 0x02=MEDIUM, 0x03=HIGH
  /// [intensity] 0-255 (default 200)
  /// [durationMs] vibration duration in ms (default 500)
  Future<void> vibrate({int mode = 0x01, int intensity = 200, int durationMs = 500}) async {
    if (_vibrationCtrlChar == null) return;
    final durationHigh = (durationMs >> 8) & 0xFF;
    final durationLow = durationMs & 0xFF;
    await _vibrationCtrlChar!.write([mode, intensity, durationHigh, durationLow]);
  }

  /// Read current device status
  Future<DeviceStatus?> readStatus() async {
    if (_deviceStatusChar == null) return null;
    final value = await _deviceStatusChar!.read();
    return DeviceStatus.fromBytes(Uint8List.fromList(value));
  }

  /// Disconnect from device
  Future<void> disconnect() async {
    await _audioSubscription?.cancel();
    await _statusSubscription?.cancel();
    await _connectionSubscription?.cancel();
    await _device?.disconnect();
    _device = null;
    _psyService = null;
    _audioStreamChar = null;
    _vibrationCtrlChar = null;
    _deviceStatusChar = null;
    _audioCtrlChar = null;
    _connectionStreamController.add(false);
  }

  void dispose() {
    disconnect();
    _audioStreamController.close();
    _statusStreamController.close();
    _connectionStreamController.close();
  }
}
