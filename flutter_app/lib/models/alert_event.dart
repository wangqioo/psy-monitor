import 'dart:ui';

/// P0 label definitions matching PRD Section 8
enum P0Label {
  P0_01, // 威胁/恐吓/报复性控制
  P0_02, // 侮辱/羞辱/污名化
  P0_03, // 自伤/自杀/他伤诱导
  P0_04, // 性暗示/性化言语/暧昧邀约
  P0_05, // 泄密威胁/未经同意录音或传播
}

enum Severity { CRITICAL, HIGH }

/// Risk event from the identification service
/// Per PRD, counselor only receives minimal info (severity + vibration)
/// Full event details are only visible on the admin dashboard
class RiskAlert {
  final String id;
  final Severity severity;
  final int vibrationMode;
  final DateTime timestamp;

  RiskAlert({
    required this.id,
    required this.severity,
    this.vibrationMode = 2,
    required this.timestamp,
  });

  factory RiskAlert.fromJson(Map<String, dynamic> json) {
    return RiskAlert(
      id: json['id'] ?? '',
      severity: json['severity'] == 'CRITICAL' ? Severity.CRITICAL : Severity.HIGH,
      vibrationMode: json['vibrationMode'] ?? 2,
      timestamp: DateTime.fromMillisecondsSinceEpoch(json['timestamp'] ?? 0),
    );
  }

  Color get color {
    switch (severity) {
      case Severity.CRITICAL:
        return const Color(0xFFEF4444);
      case Severity.HIGH:
        return const Color(0xFFF97316);
    }
  }
}
