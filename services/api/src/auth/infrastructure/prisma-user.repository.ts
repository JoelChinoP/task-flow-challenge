import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { Prisma } from '../../generated/prisma/client.js';
import { UserRepository } from '../application/ports.js';
import { EmailTakenError, type NewUser, type User } from '../domain/user.js';

const UNIQUE_VIOLATION = 'P2002';

@Injectable()
export class PrismaUserRepository extends UserRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async insert(user: NewUser): Promise<User> {
    try {
      return await this.prisma.user.create({ data: user });
    } catch (error) {
      // The unique index decides, so two simultaneous registrations cannot both win.
      const isTaken =
        error instanceof Prisma.PrismaClientKnownRequestError && error.code === UNIQUE_VIOLATION;
      throw isTaken ? new EmailTakenError() : error;
    }
  }

  findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { email } });
  }

  findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }
}
