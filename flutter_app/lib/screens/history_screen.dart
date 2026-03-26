import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:http/http.dart' as http;
import '../providers/settings_provider.dart';

class HistoryScreen extends StatefulWidget {
  const HistoryScreen({super.key});

  @override
  State<HistoryScreen> createState() => _HistoryScreenState();
}

class _HistoryScreenState extends State<HistoryScreen> {
  List<dynamic> _sessions = [];
  bool _loading = true;
  int _page = 1;
  int _totalPages = 1;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _loadHistory());
  }

  Future<void> _loadHistory() async {
    setState(() => _loading = true);
    try {
      final settings = context.read<SettingsProvider>();
      final res = await http.get(Uri.parse('${settings.serverUrl}/api/history?page=$_page&limit=20'));
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        setState(() {
          _sessions = data['items'] ?? [];
          _totalPages = data['totalPages'] ?? 1;
          _loading = false;
        });
      }
    } catch (e) {
      setState(() => _loading = false);
      debugPrint('Load history error: $e');
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('会话记录')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _sessions.isEmpty
              ? const Center(child: Text('暂无会话记录', style: TextStyle(color: Color(0xFF6B7280))))
              : Column(
                  children: [
                    Expanded(
                      child: RefreshIndicator(
                        onRefresh: _loadHistory,
                        child: ListView.builder(
                          padding: const EdgeInsets.all(12),
                          itemCount: _sessions.length,
                          itemBuilder: (_, i) => _buildSessionCard(_sessions[i]),
                        ),
                      ),
                    ),
                    _buildPagination(),
                  ],
                ),
    );
  }

  Widget _buildSessionCard(dynamic session) {
    final eventCount = session['eventCount'] ?? 0;
    final duration = session['duration'] ?? 0;
    final startTime = DateTime.tryParse(session['startTime'] ?? '') ?? DateTime.now();

    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: () => _showSessionDetail(session['id']),
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    session['counselorName'] ?? '-',
                    style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15),
                  ),
                  Text(
                    _formatDuration(duration),
                    style: const TextStyle(color: Color(0xFF9CA3AF), fontSize: 12),
                  ),
                ],
              ),
              const SizedBox(height: 6),
              Text(
                '${startTime.month}/${startTime.day} ${startTime.hour.toString().padLeft(2, '0')}:${startTime.minute.toString().padLeft(2, '0')}',
                style: const TextStyle(color: Color(0xFF6B7280), fontSize: 12),
              ),
              const SizedBox(height: 8),
              // PRD: Counselor sees minimal info - just event count
              if (eventCount > 0)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                  decoration: BoxDecoration(
                    color: const Color(0xFFEF4444).withOpacity(0.12),
                    borderRadius: BorderRadius.circular(4),
                  ),
                  child: Text(
                    '$eventCount 个系统提示',
                    style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w700, color: Color(0xFFEF4444)),
                  ),
                )
              else
                const Text('无系统提示', style: TextStyle(color: Color(0xFF6B7280), fontSize: 11)),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildPagination() {
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 12),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          IconButton(
            icon: const Icon(Icons.chevron_left),
            onPressed: _page > 1 ? () { setState(() => _page--); _loadHistory(); } : null,
          ),
          Text('$_page / $_totalPages', style: const TextStyle(fontSize: 13)),
          IconButton(
            icon: const Icon(Icons.chevron_right),
            onPressed: _page < _totalPages ? () { setState(() => _page++); _loadHistory(); } : null,
          ),
        ],
      ),
    );
  }

  Future<void> _showSessionDetail(String id) async {
    try {
      final settings = context.read<SettingsProvider>();
      final res = await http.get(Uri.parse('${settings.serverUrl}/api/history/$id'));
      if (res.statusCode != 200) return;
      final session = jsonDecode(res.body);
      if (!mounted) return;

      showModalBottomSheet(
        context: context,
        isScrollControlled: true,
        backgroundColor: const Color(0xFF222636),
        shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(16)),
        ),
        builder: (_) => DraggableScrollableSheet(
          initialChildSize: 0.85,
          maxChildSize: 0.95,
          minChildSize: 0.5,
          expand: false,
          builder: (_, scrollController) => _SessionDetailSheet(
            session: session,
            scrollController: scrollController,
          ),
        ),
      );
    } catch (e) {
      debugPrint('Load session detail error: $e');
    }
  }

  String _formatDuration(int seconds) {
    if (seconds < 60) return '${seconds}秒';
    final m = seconds ~/ 60;
    final s = seconds % 60;
    return '$m分${s > 0 ? '${s}秒' : ''}';
  }
}

class _SessionDetailSheet extends StatelessWidget {
  final Map<String, dynamic> session;
  final ScrollController scrollController;

  const _SessionDetailSheet({required this.session, required this.scrollController});

  @override
  Widget build(BuildContext context) {
    final transcript = session['transcript'] as List? ?? [];
    final eventCount = session['eventCount'] ?? 0;

    return ListView(
      controller: scrollController,
      padding: const EdgeInsets.all(20),
      children: [
        Center(
          child: Container(
            width: 40, height: 4, margin: const EdgeInsets.only(bottom: 16),
            decoration: BoxDecoration(color: Colors.white24, borderRadius: BorderRadius.circular(2)),
          ),
        ),
        Text(
          session['counselorName'] ?? '-',
          style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700),
        ),
        const SizedBox(height: 8),
        // PRD: Counselor only sees event count, not label details
        if (eventCount > 0)
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
            decoration: BoxDecoration(
              color: const Color(0xFFEF4444).withOpacity(0.12),
              borderRadius: BorderRadius.circular(6),
            ),
            child: Text(
              '$eventCount 个系统提示',
              style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: Color(0xFFEF4444)),
            ),
          ),
        const SizedBox(height: 20),

        // Transcript section
        const Text('会话记录', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: Color(0xFF9CA3AF))),
        const SizedBox(height: 8),
        ...transcript.map((t) => _buildTranscriptItem(t)),
      ],
    );
  }

  Widget _buildTranscriptItem(dynamic t) {
    final hasEvent = t['event_id'] != null;
    final time = DateTime.fromMillisecondsSinceEpoch(t['timestamp'] ?? 0);

    return Container(
      margin: const EdgeInsets.only(bottom: 4),
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: hasEvent ? const Color(0xFFEF4444).withOpacity(0.06) : null,
        borderRadius: BorderRadius.circular(6),
        border: hasEvent ? const Border(left: BorderSide(color: Color(0xFFEF4444), width: 3)) : null,
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            '${time.hour.toString().padLeft(2, '0')}:${time.minute.toString().padLeft(2, '0')} ',
            style: const TextStyle(fontSize: 10, color: Color(0xFF6B7280)),
          ),
          Expanded(child: Text(t['text'] ?? '', style: const TextStyle(fontSize: 13))),
        ],
      ),
    );
  }
}
