import 'package:dio/dio.dart';

/// Normalized application-facing error, so the UI never has to reason about
/// raw HTTP. [message] is in English; screens show
/// `AppLocalizations.errorText(error)` instead.
class ApiException implements Exception {
  const ApiException({required this.message, this.statusCode});

  final String message;

  /// Null when no response arrived.
  final int? statusCode;

  static const String offline = "Can't reach the server";

  bool get isUnauthorized => statusCode == 401;

  /// Maps a low-level [DioException] into an [ApiException].
  factory ApiException.fromDio(DioException e) {
    final error = e.error;
    if (error is ApiException) return error;
    final response = e.response;
    return response == null
        ? const ApiException(message: offline)
        : ApiException.fromResponse(response);
  }

  /// Parses the standard API error body:
  /// `{ statusCode, error, message: "..." | ["...", ...], timestamp, path }`
  factory ApiException.fromResponse(Response<dynamic> response) {
    final data = response.data;
    final message = data is Map ? data['message'] : null;
    return ApiException(
      message: switch (message) {
        String m => m,
        List<dynamic> m => m.join('\n'),
        _ => 'Something went wrong',
      },
      statusCode: response.statusCode,
    );
  }

  @override
  String toString() => message;
}
