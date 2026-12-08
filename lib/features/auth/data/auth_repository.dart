import '../domain/app_user.dart';

/// Abstract interface for Authentication.
abstract class AuthRepository {
  Stream<AppUser?> authStateChanges();
  AppUser? get currentUser;
  Future<void> login(String institutionId, String password);
  Future<void> requestActivation(String institutionId);
  Future<ActivationGrant> verifyOtp(String institutionId, String otp);
  Future<void> setPassword({
    required String institutionId,
    required String activationGrant,
    required String password,
  });
  /// Sends a reset code to an activated account's registered email.
  Future<void> requestPasswordReset(String institutionId);
  /// Verifies the emailed code and sets a new password. Signs out all devices.
  Future<void> resetPassword({
    required String institutionId,
    required String otp,
    required String password,
  });
  /// Student self sign-up, step 1: emails a code to the student's personal email.
  /// Returns the server's message (it names the masked email).
  Future<String> requestStudentSignup({required String studentNumber, required String email});
  /// Step 2: verifies the code and sets a password. The account then waits
  /// for approval by the class teacher or HOD before the student can sign in.
  Future<String> completeStudentSignup({
    required String studentNumber,
    required String otp,
    required String password,
  });
  Future<AppUser?> restoreSession();
  Future<void> logout();
}

class ActivationGrant {
  final String value;
  final Duration expiresIn;

  const ActivationGrant({required this.value, required this.expiresIn});
}
