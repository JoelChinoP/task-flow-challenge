import { EmailTakenError, InvalidCredentialsError, UnauthenticatedError } from '../domain/user.js';
import {
  FakePasswordHasher,
  FakeTokenService,
  InMemoryUserRepository,
} from '../../../test/fakes.js';
import { AuthService } from './auth.service.js';

const credentials = { email: 'ana@example.com', password: 'correct horse' };

describe('AuthService', () => {
  let users: InMemoryUserRepository;
  let hasher: FakePasswordHasher;
  let auth: AuthService;

  beforeEach(() => {
    users = new InMemoryUserRepository();
    hasher = new FakePasswordHasher();
    auth = new AuthService(users, hasher, new FakeTokenService());
  });

  it('registers with a normalized email and never stores the password', async () => {
    const { user } = await auth.register({ ...credentials, email: '  Ana@Example.COM ' });

    expect(user.email).toBe('ana@example.com');
    expect(user.passwordHash).not.toBe(credentials.password);
    await expect(auth.login({ ...credentials, email: 'ANA@example.com' })).resolves.toMatchObject({
      user: { id: user.id },
    });
  });

  it('rejects an email that is already registered', async () => {
    await auth.register(credentials);
    await expect(auth.register(credentials)).rejects.toThrow(EmailTakenError);
  });

  it('answers the same to a wrong password and to an unknown email', async () => {
    await auth.register(credentials);

    await expect(auth.login({ ...credentials, password: 'wrong' })).rejects.toThrow(
      InvalidCredentialsError,
    );
    await expect(auth.login({ ...credentials, email: 'bob@example.com' })).rejects.toThrow(
      InvalidCredentialsError,
    );
    // Both attempts paid for a verification, so timing does not tell them apart.
    expect(hasher.verifications).toBe(2);
  });

  it('rejects a valid token whose user no longer exists', async () => {
    const { user, accessToken } = await auth.register(credentials);
    await expect(auth.authenticate(accessToken.value)).resolves.toMatchObject({ id: user.id });

    users.users.length = 0;
    await expect(auth.authenticate(accessToken.value)).rejects.toThrow(UnauthenticatedError);
  });
});
