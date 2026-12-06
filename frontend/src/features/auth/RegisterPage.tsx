import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"
import { Link, useNavigate } from "react-router"
import { fieldErrors, problemKind } from "@/api/errors.ts"
import { ProblemAlert } from "@/components/ProblemAlert.tsx"
import { TextField } from "@/components/TextField.tsx"
import { Button } from "@/components/ui/button.tsx"
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from "@/components/ui/card.tsx"
import { useLogin, useRegister } from "@/features/auth/mutations.ts"
import { registerSchema } from "@/features/auth/schemas.ts"
import type { RegisterInput } from "@/features/auth/schemas.ts"

export const RegisterPage = () => {
    const register = useRegister()
    const login = useLogin()
    const navigate = useNavigate()
    const form = useForm<RegisterInput>({
        resolver: zodResolver(registerSchema),
        defaultValues: { displayName: "", email: "", password: "" },
    })
    const { errors } = form.formState

    const onSubmit = (values: RegisterInput) =>
        register.mutate(values, {
            // The account exists now. Log in with the same credentials, so the user
            // does not type them twice; if that fails, the login page is the way in.
            onSuccess: () =>
                login.mutate(
                    { email: values.email, password: values.password },
                    { onError: () => navigate("/login") },
                ),
            // The server found what the schema here let through: show it at the field.
            onError: (error) =>
                fieldErrors(error).forEach(({ field, message }) => {
                    if (field && field in values) {
                        form.setError(field as keyof RegisterInput, { message })
                    }
                }),
        })

    return (
        <main className="flex min-h-svh items-center justify-center p-4">
            <Card>
                <CardHeader>
                    <CardTitle>
                        <h1>Register</h1>
                    </CardTitle>
                    <CardDescription>
                        Already registered?{" "}
                        <Link className="underline" to="/login">
                            Log in
                        </Link>
                    </CardDescription>
                </CardHeader>

                <CardContent>
                    <form
                        noValidate
                        className="grid gap-4"
                        onSubmit={form.handleSubmit(onSubmit)}
                    >
                        {register.isError &&
                            problemKind(register.error) !==
                                "validation-failed" && (
                                <ProblemAlert error={register.error} />
                            )}
                        <TextField
                            label="Name"
                            autoComplete="name"
                            error={errors.displayName?.message}
                            {...form.register("displayName")}
                        />
                        <TextField
                            label="Email"
                            type="email"
                            autoComplete="email"
                            error={errors.email?.message}
                            {...form.register("email")}
                        />
                        <TextField
                            label="Password"
                            type="password"
                            autoComplete="new-password"
                            error={errors.password?.message}
                            {...form.register("password")}
                        />
                        <Button
                            type="submit"
                            disabled={register.isPending || login.isPending}
                        >
                            Register
                        </Button>
                    </form>{" "}
                </CardContent>
            </Card>
        </main>
    )
}
