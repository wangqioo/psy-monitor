import 'dart:async';
import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:flutter_blue_plus/flutter_blue_plus.dart';
import '../services/ble_service.dart';

class BleProvider extends ChangeNotifier {
  final BleService _bleService = BleService();

  bool _isScanning = false;
  bool _isConnected = false;
  List<ScanResult> _scanResults = [];
  DeviceStatus? _deviceStatus;
  String? _connectedDeviceName;

  bool get isScanning => _isScanning;
  bool get isConnected => _isConnected;
  List<ScanResult> get scanResults => _scanResults;
  DeviceStatus? get deviceStatus => _deviceStatus;
  String? get connectedDeviceName => _connectedDeviceName;
  BleService get service => _bleService;

  StreamSubscription? _connectionSub;
  StreamSubscription? _statusSub;

  BleProvider() {
    _connectionSub = _bleService.connectionStream.listen((connected) {
      _isConnected = connected;
      if (!connected) {
        _connectedDeviceName = null;
        _deviceStatus = null;
      }
      notifyListeners();
    });

    _statusSub = _bleService.statusStream.listen((status) {
      _deviceStatus = status;
      notifyListeners();
    });
  }

  Future<void> startScan() async {
    _isScanning = true;
    _scanResults = [];
    notifyListeners();

    try {
      _scanResults = await _bleService.scan();
    } catch (e) {
      debugPrint('BLE scan error: $e');
    }

    _isScanning = false;
    notifyListeners();
  }

  Future<bool> connectDevice(BluetoothDevice device) async {
    final ok = await _bleService.connect(device);
    if (ok) {
      _connectedDeviceName = device.platformName.isNotEmpty ? device.platformName : device.remoteId.str;
      _deviceStatus = await _bleService.readStatus();
      notifyListeners();
    }
    return ok;
  }

  Future<void> disconnect() async {
    await _bleService.disconnect();
    _isConnected = false;
    _connectedDeviceName = null;
    _deviceStatus = null;
    notifyListeners();
  }

  /// Send vibration to necklace
  Future<void> vibrateForAlert(String level) async {
    if (!_isConnected) return;
    final mode = VibrationMode.fromAlertLevel(level);
    final intensity = level == 'HIGH' ? 255 : level == 'MEDIUM' ? 200 : 150;
    final duration = level == 'HIGH' ? 1000 : level == 'MEDIUM' ? 600 : 300;
    await _bleService.vibrate(mode: mode, intensity: intensity, durationMs: duration);
  }

  @override
  void dispose() {
    _connectionSub?.cancel();
    _statusSub?.cancel();
    _bleService.dispose();
    super.dispose();
  }
}
