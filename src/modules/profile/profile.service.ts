import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Role as PrismaRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';

import { AuthService } from '../../auth/auth.service';
import { Role } from '../../common/enums/role.enum';
import { AuthUser } from '../../common/interfaces/auth-user.interface';
import { PrismaService } from '../../database/prisma.service';

import { UpdateProfileDto } from './dto/update-profile.dto';

type OwnedDealerProfile = {
  id: string;
  name: string;
  createdAt: Date;
  updatedAt: Date;
};

type BrokerProfile = {
  id: string;
  brokerCode: string;
  createdAt: Date;
  updatedAt: Date;
  dealer: {
    id: string;
    name: string;
  };
};

type CustomerProfile = {
  id: string;
  customerCode: string | null;
  createdAt: Date;
  updatedAt: Date;
  dealer: {
    id: string;
    name: string;
  };
};

export type CurrentProfileResponse = {
  user: {
    id: string;
    name: string;
    email: string;
    role: PrismaRole;
    emailVerifiedAt: Date | null;
    mfaEnabledAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  };
  dealerProfile: {
    ownedDealers: OwnedDealerProfile[];
  } | null;
  brokerProfile: BrokerProfile | null;
  customerProfile: CustomerProfile | null;
};

@Injectable()
export class ProfileService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
  ) {}

  async getCurrentProfile(actor: AuthUser): Promise<CurrentProfileResponse> {
    const user = await this.prisma.user.findUnique({
      where: { id: actor.id },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        emailVerifiedAt: true,
        mfaEnabledAt: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    let dealerProfile: CurrentProfileResponse['dealerProfile'] = null;
    let brokerProfile: CurrentProfileResponse['brokerProfile'] = null;
    let customerProfile: CurrentProfileResponse['customerProfile'] = null;

    if (actor.role === Role.DEALER) {
      const ownedDealers = await this.prisma.safe.dealer.findMany({
        where: { ownerId: actor.id },
        select: {
          id: true,
          name: true,
          createdAt: true,
          updatedAt: true,
        },
        orderBy: [{ name: 'asc' }, { createdAt: 'desc' }],
      });

      dealerProfile = { ownedDealers };
    }

    if (actor.role === Role.BROKER) {
      brokerProfile = await this.prisma.safe.broker.findUnique({
        where: { userId: actor.id },
        select: {
          id: true,
          brokerCode: true,
          createdAt: true,
          updatedAt: true,
          dealer: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      });
    }

    if (actor.role === Role.CUSTOMER) {
      customerProfile = await this.prisma.safe.customer.findUnique({
        where: { userId: actor.id },
        select: {
          id: true,
          customerCode: true,
          createdAt: true,
          updatedAt: true,
          dealer: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      });
    }

    return {
      user,
      dealerProfile,
      brokerProfile,
      customerProfile,
    };
  }

  async updateCurrentProfile(
    actor: AuthUser,
    dto: UpdateProfileDto,
  ): Promise<CurrentProfileResponse> {
    const user = await this.prisma.user.findUnique({
      where: { id: actor.id },
      select: {
        id: true,
        name: true,
        email: true,
        password: true,
      },
    });

    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    const hasUserUpdates =
      dto.name !== undefined || dto.email !== undefined || dto.newPassword !== undefined;
    const emailChanged = dto.email !== undefined && dto.email.trim().toLowerCase() !== user.email;

    if (!hasUserUpdates && dto.ownedDealers === undefined) {
      return this.getCurrentProfile(actor);
    }

    if (dto.newPassword && !dto.currentPassword) {
      throw new BadRequestException('Current password is required to set a new password');
    }

    if (dto.newPassword && dto.currentPassword) {
      const passwordMatches = await bcrypt.compare(dto.currentPassword, user.password);

      if (!passwordMatches) {
        throw new UnauthorizedException('Current password is incorrect');
      }
    }

    if (dto.email && dto.email !== user.email) {
      const existingUser = await this.prisma.user.findUnique({
        where: { email: dto.email },
        select: { id: true },
      });

      if (existingUser && existingUser.id !== actor.id) {
        throw new BadRequestException('Email is already registered');
      }
    }

    if (dto.ownedDealers !== undefined) {
      if (actor.role !== Role.DEALER) {
        throw new BadRequestException('Only dealers can update owned dealer profiles');
      }

      const ownedDealers = await this.prisma.safe.dealer.findMany({
        where: { ownerId: actor.id },
        select: { id: true },
      });

      const ownedDealerIds = new Set(ownedDealers.map((dealer) => dealer.id));

      for (const dealer of dto.ownedDealers) {
        if (!ownedDealerIds.has(dealer.id)) {
          throw new UnauthorizedException('You can only update your own dealerships');
        }
      }
    }

    const userData: { name?: string; email?: string; password?: string; emailVerifiedAt?: null } =
      {};

    if (dto.name !== undefined) {
      userData.name = dto.name.trim();
    }

    if (dto.email !== undefined) {
      userData.email = dto.email.trim().toLowerCase();
      if (emailChanged) {
        userData.emailVerifiedAt = null;
      }
    }

    if (dto.newPassword) {
      userData.password = await bcrypt.hash(dto.newPassword, 10);
    }

    await this.prisma.$transaction(async (transaction) => {
      if (hasUserUpdates) {
        await transaction.user.update({
          where: { id: actor.id },
          data: userData,
        });
      }

      if (dto.ownedDealers?.length) {
        await Promise.all(
          dto.ownedDealers.map((dealer) =>
            transaction.dealer.update({
              where: { id: dealer.id },
              data: { name: dealer.name.trim() },
            }),
          ),
        );
      }
    });

    if (dto.newPassword) {
      await this.authService.revokeAllSessions(actor.id);
    }

    if (emailChanged) {
      await this.authService.issueEmailVerificationForUser(actor.id, true);
    }

    return this.getCurrentProfile(actor);
  }
}
