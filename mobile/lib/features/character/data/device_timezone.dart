import 'package:flutter_timezone/flutter_timezone.dart';

/// IANA name of the device's time zone, e.g. `Europe/Kyiv`. Falls back to UTC
/// where the platform can't tell.
Future<String> deviceTimezone() async {
  try {
    return (await FlutterTimezone.getLocalTimezone()).identifier;
  } catch (_) {
    return 'UTC';
  }
}
