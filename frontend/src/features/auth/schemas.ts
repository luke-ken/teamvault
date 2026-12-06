import { z } from "zod"

// Fast feedback in the form. The same rules as the backend's request records, which stay
// the authority: whatever passes here can still come back as validation-failed.
export const loginSchema = z.object({
    email: z.email("Enter a valid email address"),
    password: z.string().min(1, "Enter your password"),
})

export const registerSchema = z.object({
    displayName: z
        .string()
        .trim()
        .min(1, "Enter your name")
        .max(100, "At most 100 characters"),
    email: z
        .email("Enter a valid email address")
        .max(254, "At most 254 characters"),
    // 72 is the bcrypt input limit on the server.
    password: z
        .string()
        .min(8, "At least 8 characters")
        .max(72, "At most 72 characters"),
})

export type LoginInput = z.infer<typeof loginSchema>
export type RegisterInput = z.infer<typeof registerSchema>
