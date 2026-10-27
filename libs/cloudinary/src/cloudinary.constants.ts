export const CLOUDINARY = Symbol('CLOUDINARY');

export const CloudinaryFolder = {
  USERS: 'users',
  ADMINS: 'admins',
  POSTS: 'posts',
} as const;

export type CloudinaryFolder =
  (typeof CloudinaryFolder)[keyof typeof CloudinaryFolder];
