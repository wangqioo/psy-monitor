import 'dart:async';
import 'dart:convert';
import 'package:web_socket_channel/web_socket_channel.dart';
import 'package:web_socket_channel/io.dart';

typedef WsMessageCallback = void Function(Map<String, dynamic> message);
typedef WsVoidCallback = void Function();

class WebSocketService {
  WebSocketChannel? _channel;
  StreamSubscription? _subscription;
  WsMessageCallback? onMessage;
  WsVoidCallback? onConnected;
  WsVoidCallback? onDisconnected;
  String _serverUrl = '';
  bool _shouldReconnect = false;
  Timer? _reconnectTimer;

  bool get isConnected => _channel != null;

  void connect(String serverUrl, {String type = 'counselor'}) {
    _serverUrl = serverUrl;
    _shouldReconnect = true;
    _doConnect(type);
  }

  void _doConnect(String type) {
    try {
      final wsUrl = _serverUrl.replaceFirst('http', 'ws');
      _channel = IOWebSocketChannel.connect('$wsUrl/ws?type=$type');

      _subscription = _channel!.stream.listen(
        (data) {
          try {
            final msg = jsonDecode(data as String) as Map<String, dynamic>;
            onMessage?.call(msg);
          } catch (_) {}
        },
        onDone: () {
          _channel = null;
          onDisconnected?.call();
          _scheduleReconnect(type);
        },
        onError: (_) {
          _channel = null;
          onDisconnected?.call();
          _scheduleReconnect(type);
        },
      );

      onConnected?.call();
    } catch (_) {
      _scheduleReconnect(type);
    }
  }

  void _scheduleReconnect(String type) {
    if (!_shouldReconnect) return;
    _reconnectTimer?.cancel();
    _reconnectTimer = Timer(const Duration(seconds: 3), () => _doConnect(type));
  }

  void send(Map<String, dynamic> message) {
    if (_channel == null) return;
    try {
      _channel!.sink.add(jsonEncode(message));
    } catch (_) {}
  }

  void disconnect() {
    _shouldReconnect = false;
    _reconnectTimer?.cancel();
    _subscription?.cancel();
    _channel?.sink.close();
    _channel = null;
  }
}
