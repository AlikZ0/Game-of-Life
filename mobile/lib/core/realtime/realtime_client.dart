import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:socket_io_client/socket_io_client.dart' as io;

import '../config/di.dart';
import '../config/env.dart';

class RealtimeEvent {
  const RealtimeEvent(this.name, this.data);

  /// Emitted locally after every (re)connection: something may have been
  /// missed, so screens reload.
  static const connected = 'connected';
  static const guildMessage = 'guild:message';
  static const leaderboard = 'leaderboard:update';
  static const achievementUnlocked = 'achievement-unlocked';
  static const levelUp = 'level-up';

  final String name;
  final Map<String, dynamic> data;
}

/// Live events over Socket.IO. The server closes a socket when its access token
/// expires, so the client keeps coming back with a fresh one.
class RealtimeClient {
  RealtimeClient(this._freshToken) {
    unawaited(_connect());
  }

  final Future<String?> Function() _freshToken;
  final _events = StreamController<RealtimeEvent>.broadcast();
  io.Socket? _socket;
  Timer? _retry;
  int _failures = 0;
  DateTime? _connectedAt;
  bool _closed = false;

  Stream<RealtimeEvent> get events => _events.stream;

  Future<void> _connect() async {
    String? token;
    try {
      token = await _freshToken();
      if (token == null) return; // signed out
    } catch (_) {
      return _scheduleRetry();
    }
    if (_closed) return;
    final socket = io.io(
      Env.realtimeUrl,
      io.OptionBuilder()
          .setTransports(['websocket'])
          .setAuth({'token': token})
          .enableForceNew()
          .disableReconnection()
          .disableAutoConnect()
          .build(),
    );
    _socket = socket;
    socket
      ..onConnect((_) {
        _connectedAt = DateTime.now();
        _emit(RealtimeEvent.connected, null);
      })
      ..onConnectError((_) => _scheduleRetry())
      ..onDisconnect((_) => _scheduleRetry())
      ..onAny(_emit)
      ..connect();
  }

  void _emit(String name, dynamic data) {
    if (_closed) return;
    _events.add(
      RealtimeEvent(
        name,
        data is Map ? Map<String, dynamic>.from(data) : const {},
      ),
    );
  }

  void _scheduleRetry() {
    _socket?.dispose();
    _socket = null;
    if (_closed || (_retry?.isActive ?? false)) return;
    // A rejected token looks like connect + instant disconnect; only a
    // connection that held on resets the back-off.
    final since = _connectedAt;
    _connectedAt = null;
    if (since != null && DateTime.now().difference(since).inSeconds > 10) {
      _failures = 0;
    }
    final seconds = (1 << _failures).clamp(1, 60);
    if (_failures < 6) _failures++;
    _retry = Timer(Duration(seconds: seconds), _connect);
  }

  void close() {
    _closed = true;
    _retry?.cancel();
    _socket?.dispose();
    unawaited(_events.close());
  }
}

/// Lives as long as the session; opened by the home shell.
final realtimeProvider = Provider<RealtimeClient>((ref) {
  final client = RealtimeClient(ref.watch(dioClientProvider).freshAccessToken);
  ref.onDispose(client.close);
  return client;
});

final realtimeEventsProvider = StreamProvider<RealtimeEvent>(
  (ref) => ref.watch(realtimeProvider).events,
);
