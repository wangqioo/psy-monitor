import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../providers/ble_provider.dart';

class DeviceScreen extends StatelessWidget {
  const DeviceScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('设备管理')),
      body: Consumer<BleProvider>(
        builder: (context, ble, _) {
          return ListView(
            padding: const EdgeInsets.all(16),
            children: [
              // Connection status card
              _buildStatusCard(ble),
              const SizedBox(height: 16),

              // Connected device info
              if (ble.isConnected) ...[
                _buildDeviceInfoCard(ble),
                const SizedBox(height: 16),
                _buildTestVibrateCard(ble),
                const SizedBox(height: 16),
                SizedBox(
                  width: double.infinity, height: 48,
                  child: ElevatedButton(
                    onPressed: ble.disconnect,
                    style: ElevatedButton.styleFrom(
                      backgroundColor: const Color(0xFFEF4444),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    ),
                    child: const Text('断开连接'),
                  ),
                ),
              ] else ...[
                // Scan button
                SizedBox(
                  width: double.infinity, height: 48,
                  child: ElevatedButton.icon(
                    onPressed: ble.isScanning ? null : ble.startScan,
                    icon: ble.isScanning
                        ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
                        : const Icon(Icons.bluetooth_searching),
                    label: Text(ble.isScanning ? '扫描中...' : '扫描附近设备'),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: const Color(0xFF6366F1),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    ),
                  ),
                ),
                const SizedBox(height: 16),

                // Scan results
                if (ble.scanResults.isEmpty && !ble.isScanning)
                  const Center(
                    child: Padding(
                      padding: EdgeInsets.all(40),
                      child: Column(
                        children: [
                          Icon(Icons.bluetooth_disabled, size: 48, color: Color(0xFF4B5563)),
                          SizedBox(height: 12),
                          Text('点击扫描按钮搜索 PsyMonitor 设备', style: TextStyle(color: Color(0xFF6B7280), fontSize: 13)),
                          SizedBox(height: 8),
                          Text('请确保设备已开启且在蓝牙范围内', style: TextStyle(color: Color(0xFF4B5563), fontSize: 12)),
                        ],
                      ),
                    ),
                  ),

                ...ble.scanResults.map((result) => Card(
                  margin: const EdgeInsets.only(bottom: 8),
                  child: ListTile(
                    leading: const Icon(Icons.bluetooth, color: Color(0xFF6366F1)),
                    title: Text(
                      result.device.platformName.isNotEmpty ? result.device.platformName : '未知设备',
                      style: const TextStyle(fontWeight: FontWeight.w600),
                    ),
                    subtitle: Text(
                      '${result.device.remoteId} | RSSI: ${result.rssi}',
                      style: const TextStyle(fontSize: 11, color: Color(0xFF6B7280)),
                    ),
                    trailing: ElevatedButton(
                      onPressed: () => ble.connectDevice(result.device),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: const Color(0xFF6366F1),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                        padding: const EdgeInsets.symmetric(horizontal: 16),
                      ),
                      child: const Text('连接'),
                    ),
                  ),
                )),
              ],
            ],
          );
        },
      ),
    );
  }

  Widget _buildStatusCard(BleProvider ble) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Row(
          children: [
            Container(
              width: 48, height: 48,
              decoration: BoxDecoration(
                color: ble.isConnected
                    ? const Color(0xFF22C55E).withOpacity(0.12)
                    : const Color(0xFF6B7280).withOpacity(0.12),
                borderRadius: BorderRadius.circular(12),
              ),
              child: Icon(
                ble.isConnected ? Icons.bluetooth_connected : Icons.bluetooth_disabled,
                color: ble.isConnected ? const Color(0xFF22C55E) : const Color(0xFF6B7280),
              ),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    ble.isConnected ? '已连接' : '未连接',
                    style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    ble.isConnected ? (ble.connectedDeviceName ?? '设备') : '请扫描并连接 PsyMonitor 设备',
                    style: const TextStyle(color: Color(0xFF9CA3AF), fontSize: 12),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildDeviceInfoCard(BleProvider ble) {
    final status = ble.deviceStatus;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('设备信息', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 14)),
            const SizedBox(height: 12),
            _infoRow('设备名称', ble.connectedDeviceName ?? '-'),
            _infoRow('固件版本', status?.firmwareVersion ?? '-'),
            _infoRow('电量', status != null ? '${status.battery}%' : '-'),
            _infoRow('录音状态', status?.isRecording == true ? '录音中' : '空闲'),
          ],
        ),
      ),
    );
  }

  Widget _infoRow(String label, String value) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(label, style: const TextStyle(color: Color(0xFF9CA3AF), fontSize: 13)),
          Text(value, style: const TextStyle(fontWeight: FontWeight.w500, fontSize: 13)),
        ],
      ),
    );
  }

  Widget _buildTestVibrateCard(BleProvider ble) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('振动测试', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 14)),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: _vibrateBtn('LOW', const Color(0xFF3B82F6), () => ble.vibrateForAlert('LOW')),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: _vibrateBtn('MEDIUM', const Color(0xFFF59E0B), () => ble.vibrateForAlert('MEDIUM')),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: _vibrateBtn('HIGH', const Color(0xFFEF4444), () => ble.vibrateForAlert('HIGH')),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _vibrateBtn(String label, Color color, VoidCallback onTap) {
    return ElevatedButton(
      onPressed: onTap,
      style: ElevatedButton.styleFrom(
        backgroundColor: color.withOpacity(0.15),
        foregroundColor: color,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
      ),
      child: Text(label, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 12)),
    );
  }
}
