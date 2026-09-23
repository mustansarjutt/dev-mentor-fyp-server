export const CLOUDINARY = Symbol('CLOUDINARY');

/** Sub-folders created under the root `CLOUDINARY_FOLDER`. */
export const CloudinaryFolder = {
  USERS: 'users',
  POSTS: 'posts',
} as const;

export type CloudinaryFolder =
  (typeof CloudinaryFolder)[keyof typeof CloudinaryFolder];
