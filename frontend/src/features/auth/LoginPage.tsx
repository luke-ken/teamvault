import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"
import { Link } from "react-router"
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
import { useLogin } from "@/features/auth/mutations.ts"
import { loginSchema } from "@/features/auth/schemas.ts"
import type { LoginInput } from "@/features/auth/schemas.ts"

export const LoginPage = () => {
    const login = useLogin()
    const form = useForm<LoginInput>({
        resolver: zodResolver(loginSchema),
        defaultValues: { email: "", password: "" },
    })
    const { errors } = form.formState

    return (
        <main className="flex min-h-svh items-center justify-center p-4">
            <Card className="w-full max-w-sm">
                <CardHeader>
                    <CardTitle>
                        <h1>Log in</h1>
                    </CardTitle>
                    <CardDescription>
                        No account yet?{" "}
                        <Link className="underline" to="/register">
                            Register
                        </Link>
                    </CardDescription>
                </CardHeader>

                <CardContent>
                    <form
                        noValidate
                        className="grid gap-4"
                        onSubmit={form.handleSubmit((values) =>
                            login.mutate(values),
                        )}
                    >
                        {login.isError && <ProblemAlert error={login.error} />}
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
                            autoComplete="current-password"
                            error={errors.password?.message}
                            {...form.register("password")}
                        />
                        <Button type="submit" disabled={login.isPending}>
                            Log in
                        </Button>
                    </form>
                </CardContent>
            </Card>
        </main>
    )
}
