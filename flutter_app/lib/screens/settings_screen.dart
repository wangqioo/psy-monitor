import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../providers/settings_provider.dart';

class SettingsScreen extends StatelessWidget {
  const SettingsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('设置')),
      body: Consumer<SettingsProvider>(
        builder: (context, settings, _) {
          return ListView(
            padding: const EdgeInsets.all(16),
            children: [
              // Server config
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text('服务器配置', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 15)),
                      const SizedBox(height: 14),
                      _buildField(
                        label: '服务器地址',
                        hint: 'http://192.168.1.100:3005',
                        value: settings.serverUrl,
                        onSaved: settings.setServerUrl,
                      ),
                      const SizedBox(height: 14),
                      _buildField(
                        label: '咨询师姓名',
                        hint: '请输入您的姓名',
                        value: settings.counselorName,
                        onSaved: settings.setCounselorName,
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 16),

              // Notification config
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text('提醒设置', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 15)),
                      const SizedBox(height: 8),
                      SwitchListTile(
                        title: const Text('振动提醒', style: TextStyle(fontSize: 14)),
                        subtitle: const Text('收到预警时手机振动', style: TextStyle(fontSize: 12, color: Color(0xFF9CA3AF))),
                        value: settings.vibrationEnabled,
                        onChanged: settings.setVibrationEnabled,
                        activeColor: const Color(0xFF6366F1),
                        contentPadding: EdgeInsets.zero,
                      ),
                      SwitchListTile(
                        title: const Text('声音提醒', style: TextStyle(fontSize: 14)),
                        subtitle: const Text('收到预警时播放提示音', style: TextStyle(fontSize: 12, color: Color(0xFF9CA3AF))),
                        value: settings.soundEnabled,
                        onChanged: settings.setSoundEnabled,
                        activeColor: const Color(0xFF6366F1),
                        contentPadding: EdgeInsets.zero,
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 16),

              // About
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text('关于', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 15)),
                      const SizedBox(height: 12),
                      _aboutRow('应用版本', 'v1.0.0'),
                      _aboutRow('协议版本', 'WebSocket v1'),
                      _aboutRow('BLE服务', 'PsyMonitor GATT v1'),
                    ],
                  ),
                ),
              ),
            ],
          );
        },
      ),
    );
  }

  Widget _buildField({
    required String label,
    required String hint,
    required String value,
    required Function(String) onSaved,
  }) {
    final controller = TextEditingController(text: value);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: const TextStyle(fontSize: 12, color: Color(0xFF9CA3AF))),
        const SizedBox(height: 6),
        TextField(
          controller: controller,
          decoration: InputDecoration(
            hintText: hint,
            hintStyle: const TextStyle(color: Color(0xFF6B7280), fontSize: 14),
            filled: true,
            fillColor: const Color(0xFF2A2E3F),
            border: OutlineInputBorder(
              borderRadius: BorderRadius.circular(8),
              borderSide: const BorderSide(color: Color(0xFF2D3148)),
            ),
            enabledBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(8),
              borderSide: const BorderSide(color: Color(0xFF2D3148)),
            ),
            focusedBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(8),
              borderSide: const BorderSide(color: Color(0xFF6366F1)),
            ),
            contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
            isDense: true,
          ),
          style: const TextStyle(fontSize: 14),
          onSubmitted: onSaved,
          onEditingComplete: () => onSaved(controller.text),
        ),
      ],
    );
  }

  Widget _aboutRow(String label, String value) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(label, style: const TextStyle(color: Color(0xFF9CA3AF), fontSize: 13)),
          Text(value, style: const TextStyle(fontSize: 13)),
        ],
      ),
    );
  }
}
