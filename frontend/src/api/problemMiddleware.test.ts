import { http, HttpResponse } from "msw"
import { expect, test } from "vitest"
import { api } from "@/api/client.ts"
import { server } from "@/test/server.ts"

test("an error without a problem body becomes a problem without a type", async () => {
    server.use(
        http.get("*/api/ping", () => new HttpResponse(null, { status: 502 })),
    )

    const { error, response } = await api.GET("/api/ping")

    expect(response.status).toBe(502)
    expect(error).toMatchObject({
        status: 502,
        detail: "The server gave no usable answer.",
    })
    expect(error?.type).toBeUndefined()
})

test("a problem from the backend passes through unchanged", async () => {
    const problem = {
        type: "https://example.com/errors#not-found",
        title: "Not Found",
        status: 404,
        detail: "No such thing",
        requestId: "r-1",
    }
    server.use(
        http.get("*/api/ping", () =>
            HttpResponse.json(problem, {
                status: 404,
                headers: { "Content-Type": "application/problem+json" },
            }),
        ),
    )

    const { error } = await api.GET("/api/ping")

    expect(error).toEqual(problem)
})
