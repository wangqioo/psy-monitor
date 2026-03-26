import 'dart:async';
import 'package:flutter/material.dart';
import 'package:vibration/vibration.dart';
import '../models/alert_event.dart';
import '../models/transcript_item.dart';
import '../models/session_state.dart';
import '../services/websocket_service.dart';
import 'settings_provider.dart';

class SessionProvider extends ChangeNotifier {
  final WebSocketService _ws = WebSocketService();
  SettingsProvider? _settings;

  SessionState _state = const SessionState();
  final List<TranscriptItem> _transcript = [];
  final List<RiskAlert> _alerts = [];
  Timer? _timer;

  SessionState get state => _state;
  List<TranscriptItem> get transcript => List.unmodifiable(_transcript);
  List<RiskAlert> get alerts => List.unmodifiable(_alerts);
  bool get isConnected => _ws.isConnected;

  void updateSettings(SettingsProvider settings) {
    _settings = settings;
  }

  Future<void> startSession() async {
    if (_settings == null) return;
    _state = _state.copyWith(status: SessionStatus.connecting);
    notifyListeners();

    _ws.onMessage = _handleMessage;
    _ws.onConnected = () {
      _ws.send({
        'type': 'session_start',
        'counselorName': _settings!.counselorName.isNotEmpty
            ? _settings!.counselorName
            : 'App用户',
      });
    };
    _ws.onDisconnected = () {
      if (_state.status == SessionStatus.active) {
        _state = _state.copyWith(status: SessionStatus.connecting);
        notifyListeners();
      }
    };
    _ws.connect(_settings!.serverUrl);
  }

  void endSession() {
    _ws.send({'type': 'session_end'});
  }

  void sendText(String text) {
    if (_state.status != SessionStatus.active || text.trim().isEmpty) return;
    _ws.send({'type': 'transcript_input', 'text': text.trim()});
    _transcript.add(TranscriptItem(text: text.trim(), timestamp: DateTime.now()));
    notifyListeners();
  }

  void _handleMessage(Map<String, dynamic> msg) {
    switch (msg['type']) {
      case 'session_ready':
        _state = SessionState(
          status: SessionStatus.active,
          sessionId: msg['sessionId'],
          startTime: DateTime.now(),
          eventCount: 0,
        );
        _transcript.clear();
        _alerts.clear();
        _startTimer();
        notifyListeners();
        break;

      case 'alert':
        // PRD: Counselor gets minimal info (severity + vibration only)
        final alert = RiskAlert.fromJson(msg);
        _alerts.insert(0, alert);
        _state = _state.copyWith(eventCount: _state.eventCount + 1);

        // Mark last transcript item as flagged
        if (_transcript.isNotEmpty) {
          _transcript.last.isFlagged = true;
        }

        // Trigger device vibration
        if (_settings?.vibrationEnabled == true) {
          _triggerVibration(alert.severity);
        }

        notifyListeners();
        break;

      case 'session_summary':
        _state = _state.copyWith(status: SessionStatus.ended);
        _stopTimer();
        _ws.disconnect();
        notifyListeners();
        break;

      case 'error':
        debugPrint('[WS Error] ${msg['message']}');
        break;
    }
  }

  Future<void> _triggerVibration(Severity severity) async {
    try {
      final hasVibrator = await Vibration.hasVibrator() ?? false;
      if (!hasVibrator) return;
      switch (severity) {
        case Severity.CRITICAL:
          Vibration.vibrate(pattern: [0, 300, 100, 300, 100, 500], intensities: [255, 0, 255, 0, 255]);
          break;
        case Severity.HIGH:
          Vibration.vibrate(pattern: [0, 200, 100, 200], intensities: [200, 0, 200]);
          break;
      }
    } catch (_) {}
  }

  void _startTimer() {
    _timer?.cancel();
    _timer = Timer.periodic(const Duration(seconds: 1), (_) => notifyListeners());
  }

  void _stopTimer() {
    _timer?.cancel();
    _timer = null;
  }

  void reset() {
    _ws.disconnect();
    _stopTimer();
    _state = const SessionState();
    _transcript.clear();
    _alerts.clear();
    notifyListeners();
  }

  @override
  void dispose() {
    _ws.disconnect();
    _stopTimer();
    super.dispose();
  }
}
