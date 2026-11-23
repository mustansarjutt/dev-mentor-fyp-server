import type { Prisma } from '@app/prisma';
import { authUserSelect } from '../auth/auth.constants';

export const mentorProfileSelect = {
  id: true,
  githubUrl: true,
  yearsExperience: true,
  expertise: true,
  bio: true,
  approvalStatus: true,
  rejectionReason: true,
  verifiedAt: true,
} satisfies Prisma.MentorProfileSelect;

export const profileSelect = {
  ...authUserSelect,
  mentorProfile: { select: mentorProfileSelect },
} satisfies Prisma.UserSelect;
