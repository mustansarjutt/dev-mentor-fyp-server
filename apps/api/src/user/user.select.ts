import type { Prisma } from '@app/prisma';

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
  id: true,
  firstName: true,
  lastName: true,
  email: true,
  role: true,
  avatarUrl: true,
  createdAt: true,
  updatedAt: true,
  mentorProfile: { select: mentorProfileSelect },
} satisfies Prisma.UserSelect;
