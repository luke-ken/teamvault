import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { expect, test } from "vitest"
import { signOut } from "@/auth/session.ts"
import { problem, problemType } from "@/test/problems.ts"
import { renderApp } from "@/test/render.tsx"
import { server } from "@/test/server.ts"

const ada = {
    displayName: "Ada",
    email: "ada@example.com",
    password: "correct horse",
}

const registered = http.post("*/api/auth/register", () =>
    HttpResponse.json(
        { id: "u-1", email: ada.email, displayName: ada.displayName },
        { status: 201 },
    ),
)

const fillAndSubmit = async (input = ada) => {
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText("Name"), input.displayName)
    await user.type(screen.getByLabelText("Email"), input.email)
    await user.type(screen.getByLabelText("Password"), input.password)
    await user.click(screen.getByRole("button", { name: "Register" }))
}

test("a successful registration ends logged in", async () => {
    let loginBody: unknown
    server.use(
        registered,
        http.post("*/api/auth/login", async ({ request }) => {
            loginBody = await request.json()

            return HttpResponse.json({
                token: "A1",
                expiresAt: "2026-11-25T12:15:00Z",
            })
        }),
        http.get("*/api/me", () =>
            HttpResponse.json({
                id: "u-1",
                email: ada.email,
                displayName: ada.displayName,
            }),
        ),
    )

    signOut()

    renderApp("/register")
    await fillAndSubmit()

    expect(await screen.findByText("Signed in as Ada")).toBeInTheDocument()
    expect(loginBody).toEqual({ email: ada.email, password: ada.password })
})

test("a validation-failed answer lands on the fields, without an alert", async () => {
    server.use(
        http.post("*/api/auth/register", () =>
            problem(400, {
                type: problemType("validation-failed"),
                detail: "Validation failed",
                errors: [{ field: "password", message: "must not be blank" }],
            }),
        ),
    )
    signOut()

    renderApp("/register")
    // Eight spaces pass the schema here; the server knows better.
    await fillAndSubmit({ ...ada, password: "        " })

    expect(await screen.findByText("must not be blank")).toBeInTheDocument()
    expect(screen.getByLabelText("Password")).toBeInvalid()
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
})

test("a taken email shows the detail of the 409", async () => {
    server.use(
        http.post("*/api/auth/register", () =>
            problem(409, {
                type: problemType("already-exists"),
                detail: "Email already registered",
            }),
        ),
    )
    signOut()

    renderApp("/register")
    await fillAndSubmit()

    expect(await screen.findByRole("alert")).toHaveTextContent(
        "Email already registered",
    )
})

test("input that breaks the schema sends nothing", async () => {
    signOut()

    renderApp("/register")
    // No handler: a request would fail the test as unhandled.
    await fillAndSubmit({ ...ada, password: "short" })

    expect(await screen.findByText("At least 8 characters")).toBeInTheDocument()
})

test("when the login after a registration fails, the login page takes over", async () => {
    server.use(
        registered,
        http.post("*/api/auth/login", () => HttpResponse.error()),
    )
    signOut()

    renderApp("/register")
    await fillAndSubmit()

    expect(
        await screen.findByRole("heading", { name: "Log in" }),
    ).toBeInTheDocument()
})
