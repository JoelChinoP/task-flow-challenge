import { AppError } from '../../shared/app-error.js';

export interface User {
  id: string;
  /** Trimmed and lowercase. */
  email: string;
  passwordHash: string;
  createdAt: Date;
}

export class EmailTakenError extends AppError {
  readonly code = 'EMAIL_TAKEN';

  constructor() {
    super('Email is already registered');
  }
}

export class InvalidCredentialsError extends AppError {
  readonly code = 'INVALID_CREDENTIALS';

  constructor() {
    super('Email or password is incorrect');
  }
}

export class UnauthenticatedError extends AppError {
  readonly code = 'UNAUTHENTICATED';

  constructor() {
    super('A valid access token is required');
  }
}
