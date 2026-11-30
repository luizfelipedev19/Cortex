import { z } from 'zod';

export const loginBodySchema = z.object({
  username: z.string().trim().min(1).max(64),
  password: z.string().min(1).max(256),
});

export const publicUserSchema = z.object({
  id: z.uuid(),
  username: z.string(),
});

export const authUserResponseSchema = z.object({ user: publicUserSchema });

export const errorResponseSchema = z.object({
  error: z.string(),
  message: z.string().optional(),
});

export type LoginBody = z.infer<typeof loginBodySchema>;
export type PublicUser = z.infer<typeof publicUserSchema>;
export type AuthUserResponse = z.infer<typeof authUserResponseSchema>;
export type ErrorResponse = z.infer<typeof errorResponseSchema>;
