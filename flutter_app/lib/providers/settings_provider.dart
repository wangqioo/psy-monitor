import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

class SettingsProvider extends ChangeNotifier {
  String _serverUrl = 'http://192.168.1.100:3005';
  String _counselorName = '';
  bool _vibrationEnabled = true;
  bool _soundEnabled = true;

  String get serverUrl => _serverUrl;
  String get counselorName => _counselorName;
  bool get vibrationEnabled => _vibrationEnabled;
  bool get soundEnabled => _soundEnabled;

  SettingsProvider() {
    _load();
  }

  Future<void> _load() async {
    final prefs = await SharedPreferences.getInstance();
    _serverUrl = prefs.getString('serverUrl') ?? _serverUrl;
    _counselorName = prefs.getString('counselorName') ?? '';
    _vibrationEnabled = prefs.getBool('vibrationEnabled') ?? true;
    _soundEnabled = prefs.getBool('soundEnabled') ?? true;
    notifyListeners();
  }

  Future<void> setServerUrl(String url) async {
    _serverUrl = url;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('serverUrl', url);
    notifyListeners();
  }

  Future<void> setCounselorName(String name) async {
    _counselorName = name;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('counselorName', name);
    notifyListeners();
  }

  Future<void> setVibrationEnabled(bool enabled) async {
    _vibrationEnabled = enabled;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool('vibrationEnabled', enabled);
    notifyListeners();
  }

  Future<void> setSoundEnabled(bool enabled) async {
    _soundEnabled = enabled;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool('soundEnabled', enabled);
    notifyListeners();
  }
}
