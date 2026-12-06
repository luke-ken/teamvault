import { useMutation } from "@tanstack/react-query"
import { api } from "@/api/client.ts"
import { ApiError } from "@/api/errors.ts"
import { signIn, signOut } from "@/auth/session.ts"
import type { LoginInput, RegisterInput } from "@/features/auth/schemas.ts"

// No navigation here: the session changes, and the guard around the login page reacts.
export const useLogin = () =>
    useMutation({
        mutationFn: async (body: LoginInput) => {
            const { data, error } = await api.POST("/api/auth/login", { body })
            if (error) throw new ApiError(error)

            return data
        },
        onSuccess: ({ token }) => signIn(token),
    })

// A registration is not a login: the answer carries no token.
export const useRegister = () =>
    useMutation({
        mutationFn: async (body: RegisterInput) => {
            const { data, error } = await api.POST("/api/auth/register", {
                body,
            })
            if (error) throw new ApiError(error)

            return data
        },
    })

export const useLogout = () =>
    useMutation({
        mutationFn: () => api.POST("/api/auth/logout"),
        // Also when the call failed: the user asked to leave, so this browser forgets
        // the token either way.
        onSettled: signOut,
    })
