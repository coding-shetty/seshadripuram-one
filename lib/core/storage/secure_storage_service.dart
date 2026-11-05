import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

final secureStorageProvider = Provider<SecureStorageService>((ref) {
  return SecureStorageService(const FlutterSecureStorage(
    mOptions: MacOsOptions(
      usesDataProtectionKeychain: false,
    ),
  ));
});

class SecureStorageService {
  final FlutterSecureStorage _storage;
  final Map<String, String> _memoryFallback = {};

  static const String _jwtTokenKey = 'jwt_token';
  static const String _refreshTokenKey = 'refresh_token';

  SecureStorageService(this._storage);

  Future<void> saveToken(String token) async {
    _memoryFallback[_jwtTokenKey] = token;
    try {
      await _storage.write(key: _jwtTokenKey, value: token);
    } catch (_) {
      // Gracefully retained in memory fallback if platform keychain has sandbox restrictions
    }
  }

  Future<String?> getToken() async {
    try {
      final val = await _storage.read(key: _jwtTokenKey);
      if (val != null && val.isNotEmpty) return val;
    } catch (_) {}
    return _memoryFallback[_jwtTokenKey];
  }

  Future<void> deleteToken() async {
    _memoryFallback.remove(_jwtTokenKey);
    try {
      await _storage.delete(key: _jwtTokenKey);
    } catch (_) {}
  }

  Future<void> saveRefreshToken(String token) async {
    _memoryFallback[_refreshTokenKey] = token;
    try {
      await _storage.write(key: _refreshTokenKey, value: token);
    } catch (_) {
      // Gracefully retained in memory fallback if platform keychain has sandbox restrictions
    }
  }

  Future<String?> getRefreshToken() async {
    try {
      final val = await _storage.read(key: _refreshTokenKey);
      if (val != null && val.isNotEmpty) return val;
    } catch (_) {}
    return _memoryFallback[_refreshTokenKey];
  }

  Future<void> deleteRefreshToken() async {
    _memoryFallback.remove(_refreshTokenKey);
    try {
      await _storage.delete(key: _refreshTokenKey);
    } catch (_) {}
  }

  Future<void> clearAll() async {
    _memoryFallback.clear();
    try {
      await _storage.deleteAll();
    } catch (_) {}
  }
}
