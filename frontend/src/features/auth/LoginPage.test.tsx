import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { expect, test } from "vitest"
import { refreshSession, signOut } from "@/auth/session.ts"
import { problem, problemType } from "@/test/problems.ts"
import { renderApp } from "@/test/render.tsx"
import { server } from "@/test/server.ts"

const fillAndSubmit = async (email: string, password: string) => {
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText("Email"), email)
    await user.type(screen.getByLabelText("Password"), password)
    await user.click(screen.getByRole("button", { name: "Log in" }))
}

test("a login with valid input lands on the page the user came for", async () => {
    let sent: unknown
    server.use(
        http.post("*/api/auth/refresh", () => problem(401)),
        http.post("*/api/auth/login", async ({ request }) => {
            sent = await request.json()

            return HttpResponse.json({
                token: "A1",
                expiresAt: "2026-11-25T12:15:00Z",
            })
        }),
    )

    void refreshSession()
    renderApp("/some/deep/page")
    await fillAndSubmit("ada@example.com", "correct horse")

    expect(
        await screen.findByRole("heading", { name: "Page not found" }),
    ).toBeInTheDocument()
    expect(sent).toEqual({
        email: "ada@example.com",
        password: "correct horse",
    })
})

test("a wrong password shows the detail of the 401 and stays on the form", async () => {
    server.use(
        http.post("*/api/auth/login", () =>
            problem(401, {
                type: problemType("bad-credentials"),
                detail: "Invalid email or password",
                requestId: "r-1",
            }),
        ),
    )
    signOut()

    renderApp("/login")
    await fillAndSubmit("ada@example.com", "wrong")

    const alert = await screen.findByRole("alert")
    expect(alert).toHaveTextContent("Invalid email or password")
    expect(alert).not.toHaveTextContent("r-1")
    expect(screen.getByLabelText("Email")).toHaveValue("ada@example.com")
})

test("an empty form shows the schema's messages and sends nothing", async () => {
    signOut()
    const user = userEvent.setup()

    renderApp("/login")
    // No handler: a request would fail the test as unhandled.
    await user.click(await screen.findByRole("button", { name: "Log in" }))

    expect(
        await screen.findByText("Enter a valid email address"),
    ).toBeInTheDocument()
    expect(screen.getByText("Enter your password")).toBeInTheDocument()
    expect(screen.getByLabelText("Email")).toHaveAccessibleDescription(
        "Enter a valid email address",
    )
    expect(screen.getByLabelText("Email")).toBeInvalid()
})

test("a problem without a type also shows the request id", async () => {
    server.use(
        http.post("*/api/auth/login", () =>
            problem(500, {
                title: "Internal Server Error",
                detail: "Unexpected error",
                requestId: "6f1c2a9e",
            }),
        ),
    )
    signOut()

    renderApp("/login")
    await fillAndSubmit("ada@example.com", "correct horse")

    const alert = await screen.findByRole("alert")
    expect(alert).toHaveTextContent("Unexpected error")
    expect(alert).toHaveTextContent("Request id: 6f1c2a9e")
})

test("no answer at all says that the server cannot be reached", async () => {
    server.use(http.post("*/api/auth/login", () => HttpResponse.error()))
    signOut()

    renderApp("/login")
    await fillAndSubmit("ada@example.com", "correct horse")

    expect(await screen.findByRole("alert")).toHaveTextContent(
        "Cannot reach the server. Try again.",
    )
})
