import 'package:flutter/material.dart';
import '../models/transcript_item.dart';

class TranscriptBubble extends StatelessWidget {
  final TranscriptItem item;

  const TranscriptBubble({super.key, required this.item});

  @override
  Widget build(BuildContext context) {
    final time = '${item.timestamp.hour.toString().padLeft(2, '0')}:${item.timestamp.minute.toString().padLeft(2, '0')}:${item.timestamp.second.toString().padLeft(2, '0')}';

    return Container(
      margin: const EdgeInsets.only(bottom: 6),
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: item.isFlagged
            ? const Color(0xFFEF4444).withOpacity(0.06)
            : const Color(0xFF222636),
        borderRadius: BorderRadius.circular(10),
        border: Border(
          left: BorderSide(
            color: item.isFlagged ? const Color(0xFFEF4444) : Colors.transparent,
            width: 3,
          ),
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(time, style: const TextStyle(fontSize: 10, color: Color(0xFF6B7280))),
          const SizedBox(height: 3),
          Text(item.text, style: const TextStyle(fontSize: 14, height: 1.5)),
        ],
      ),
    );
  }
}
