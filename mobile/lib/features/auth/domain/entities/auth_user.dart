/// The signed-in account. Decoupled from transport DTOs.
class AuthUser {
  const AuthUser({
    required this.id,
    required this.email,
    required this.hasCharacter,
  });

  final String id;
  final String email;

  /// Whether the user has completed character creation. Drives the onboarding
  /// redirect in the router.
  final bool hasCharacter;
}
