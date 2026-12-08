import 'package:dio/dio.dart';

/// A short, human message for a failed API call: the server's own `error`
/// text when there is one, otherwise a plain connection message.
String apiErrorMessage(Object error) {
  if (error is DioException) {
    final data = error.response?.data;
    if (data is Map && data['error'] is String) return data['error'] as String;
    return 'Could not reach the server. Check your connection and try again.';
  }
  return 'Something went wrong. Please try again.';
}
