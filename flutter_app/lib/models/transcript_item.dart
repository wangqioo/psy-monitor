class TranscriptItem {
  final String text;
  final DateTime timestamp;
  bool isFlagged;

  TranscriptItem({
    required this.text,
    required this.timestamp,
    this.isFlagged = false,
  });
}
