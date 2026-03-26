enum SessionStatus { idle, connecting, active, ended }

class SessionState {
  final SessionStatus status;
  final String? sessionId;
  final DateTime? startTime;
  final int eventCount;

  const SessionState({
    this.status = SessionStatus.idle,
    this.sessionId,
    this.startTime,
    this.eventCount = 0,
  });

  SessionState copyWith({
    SessionStatus? status,
    String? sessionId,
    DateTime? startTime,
    int? eventCount,
  }) {
    return SessionState(
      status: status ?? this.status,
      sessionId: sessionId ?? this.sessionId,
      startTime: startTime ?? this.startTime,
      eventCount: eventCount ?? this.eventCount,
    );
  }

  Duration get elapsed {
    if (startTime == null) return Duration.zero;
    return DateTime.now().difference(startTime!);
  }
}
