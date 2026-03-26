import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../providers/session_provider.dart';
import '../providers/ble_provider.dart';
import '../models/session_state.dart';
import '../widgets/alert_card.dart';
import '../widgets/transcript_bubble.dart';

class SessionScreen extends StatefulWidget {
  const SessionScreen({super.key});

  @override
  State<SessionScreen> createState() => _SessionScreenState();
}

class _SessionScreenState extends State<SessionScreen> {
  final _textController = TextEditingController();
  final _scrollController = ScrollController();
  bool _showAlerts = false;

  @override
  void dispose() {
    _textController.dispose();
    _scrollController.dispose();
    super.dispose();
  }

  void _scrollToBottom() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scrollController.hasClients) {
        _scrollController.animateTo(
          _scrollController.position.maxScrollExtent,
          duration: const Duration(milliseconds: 200),
          curve: Curves.easeOut,
        );
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    return Consumer<SessionProvider>(
      builder: (context, session, _) {
        if (session.transcript.isNotEmpty) _scrollToBottom();

        return Scaffold(
          appBar: AppBar(
            title: const Text('PsyMonitor', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 18)),
            actions: [
              Consumer<BleProvider>(
                builder: (_, ble, __) => Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: Icon(
                    ble.isConnected ? Icons.bluetooth_connected : Icons.bluetooth_disabled,
                    color: ble.isConnected ? const Color(0xFF22C55E) : const Color(0xFF6B7280),
                    size: 20,
                  ),
                ),
              ),
              // Event count badge (minimal per PRD)
              if (session.state.status == SessionStatus.active)
                Stack(
                  children: [
                    IconButton(
                      icon: Icon(_showAlerts ? Icons.notifications : Icons.notifications_none),
                      onPressed: () => setState(() => _showAlerts = !_showAlerts),
                    ),
                    if (session.state.eventCount > 0)
                      Positioned(
                        right: 6, top: 6,
                        child: Container(
                          padding: const EdgeInsets.all(4),
                          decoration: const BoxDecoration(color: Color(0xFFEF4444), shape: BoxShape.circle),
                          child: Text(
                            '${session.state.eventCount}',
                            style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w700),
                          ),
                        ),
                      ),
                  ],
                ),
            ],
          ),
          body: Column(
            children: [
              _buildStatusBar(session),

              // Minimal event count (no breakdown per PRD)
              if (session.state.status == SessionStatus.active && session.state.eventCount > 0)
                _buildEventCount(session),

              Expanded(
                child: _showAlerts ? _buildAlertList(session) : _buildTranscriptList(session),
              ),

              if (session.state.status == SessionStatus.active) _buildInputBar(session),

              if (session.state.status != SessionStatus.active) _buildSessionControl(session),
            ],
          ),
        );
      },
    );
  }

  Widget _buildStatusBar(SessionProvider session) {
    Color bgColor;
    String text;
    IconData icon;

    switch (session.state.status) {
      case SessionStatus.idle:
        bgColor = const Color(0xFF2D3148);
        text = '未开始';
        icon = Icons.circle_outlined;
        break;
      case SessionStatus.connecting:
        bgColor = const Color(0xFF6366F1).withOpacity(0.15);
        text = '连接中...';
        icon = Icons.sync;
        break;
      case SessionStatus.active:
        bgColor = const Color(0xFF22C55E).withOpacity(0.12);
        text = '监控中 ${_formatDuration(session.state.elapsed)}';
        icon = Icons.fiber_manual_record;
        break;
      case SessionStatus.ended:
        bgColor = const Color(0xFF6B7280).withOpacity(0.12);
        text = '会话已结束';
        icon = Icons.stop_circle_outlined;
        break;
    }

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      color: bgColor,
      child: Row(
        children: [
          Icon(icon, size: 12, color: session.state.status == SessionStatus.active ? const Color(0xFF22C55E) : const Color(0xFF9CA3AF)),
          const SizedBox(width: 8),
          Text(text, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w500)),
        ],
      ),
    );
  }

  /// PRD: Counselor sees only total event count, no label/severity breakdown
  Widget _buildEventCount(SessionProvider session) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      decoration: const BoxDecoration(
        border: Border(bottom: BorderSide(color: Color(0xFF2D3148))),
      ),
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
            decoration: BoxDecoration(
              color: const Color(0xFFEF4444).withOpacity(0.1),
              borderRadius: BorderRadius.circular(6),
            ),
            child: Text(
              '${session.state.eventCount} 个系统提示',
              style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: Color(0xFFEF4444)),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildTranscriptList(SessionProvider session) {
    if (session.transcript.isEmpty) {
      return Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.chat_bubble_outline, size: 48, color: Colors.white.withOpacity(0.1)),
            const SizedBox(height: 12),
            Text(
              session.state.status == SessionStatus.active ? '等待输入...' : '点击下方按钮开始会话',
              style: const TextStyle(color: Color(0xFF6B7280), fontSize: 14),
            ),
          ],
        ),
      );
    }

    return ListView.builder(
      controller: _scrollController,
      padding: const EdgeInsets.all(12),
      itemCount: session.transcript.length,
      itemBuilder: (_, i) => TranscriptBubble(item: session.transcript[i]),
    );
  }

  Widget _buildAlertList(SessionProvider session) {
    if (session.alerts.isEmpty) {
      return const Center(
        child: Text('暂无系统提示', style: TextStyle(color: Color(0xFF6B7280))),
      );
    }

    return ListView.builder(
      padding: const EdgeInsets.all(12),
      itemCount: session.alerts.length,
      itemBuilder: (_, i) => AlertCard(alert: session.alerts[i]),
    );
  }

  Widget _buildInputBar(SessionProvider session) {
    return Container(
      padding: const EdgeInsets.fromLTRB(12, 8, 12, 12),
      decoration: const BoxDecoration(
        color: Color(0xFF1A1D27),
        border: Border(top: BorderSide(color: Color(0xFF2D3148))),
      ),
      child: SafeArea(
        top: false,
        child: Row(
          children: [
            Expanded(
              child: TextField(
                controller: _textController,
                decoration: InputDecoration(
                  hintText: '输入对话内容...',
                  hintStyle: const TextStyle(color: Color(0xFF6B7280), fontSize: 14),
                  filled: true,
                  fillColor: const Color(0xFF2A2E3F),
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(10),
                    borderSide: const BorderSide(color: Color(0xFF2D3148)),
                  ),
                  enabledBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(10),
                    borderSide: const BorderSide(color: Color(0xFF2D3148)),
                  ),
                  focusedBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(10),
                    borderSide: const BorderSide(color: Color(0xFF6366F1)),
                  ),
                  contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                  isDense: true,
                ),
                style: const TextStyle(fontSize: 14),
                onSubmitted: (_) => _sendText(session),
              ),
            ),
            const SizedBox(width: 8),
            SizedBox(
              height: 42,
              child: ElevatedButton(
                onPressed: () => _sendText(session),
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFF6366F1),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                ),
                child: const Text('发送', style: TextStyle(fontWeight: FontWeight.w600)),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildSessionControl(SessionProvider session) {
    return Container(
      padding: const EdgeInsets.fromLTRB(20, 12, 20, 20),
      child: SafeArea(
        top: false,
        child: Column(
          children: [
            if (session.state.status == SessionStatus.active)
              SizedBox(
                width: double.infinity,
                height: 48,
                child: ElevatedButton(
                  onPressed: session.endSession,
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFFEF4444),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                  child: const Text('结束会话', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600)),
                ),
              )
            else ...[
              SizedBox(
                width: double.infinity,
                height: 52,
                child: ElevatedButton(
                  onPressed: session.state.status == SessionStatus.connecting ? null : session.startSession,
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF6366F1),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                  child: Text(
                    session.state.status == SessionStatus.connecting ? '连接中...' : '开始会话',
                    style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
                  ),
                ),
              ),
              if (session.state.status == SessionStatus.ended)
                TextButton(
                  onPressed: session.reset,
                  child: const Text('返回初始状态', style: TextStyle(color: Color(0xFF9CA3AF))),
                ),
            ],
          ],
        ),
      ),
    );
  }

  void _sendText(SessionProvider session) {
    final text = _textController.text.trim();
    if (text.isEmpty) return;
    session.sendText(text);
    _textController.clear();
  }

  String _formatDuration(Duration d) {
    final m = d.inMinutes.toString().padLeft(2, '0');
    final s = (d.inSeconds % 60).toString().padLeft(2, '0');
    return '$m:$s';
  }
}
