import type { Middleware } from "openapi-fetch"

const PROBLEM_JSON = "application/problem+json"

export const problemMiddleware: Middleware = {
    onResponse: ({ response }) => {
        const contentType = response.headers.get("Content-Type") ?? ""
        if (response.ok || contentType.includes(PROBLEM_JSON)) return undefined

        return Response.json(
            {
                title: response.statusText || "Error",
                status: response.status,
                detail: "The server gave no usable answer.",
            },
            {
                status: response.status,
                headers: { "Content-Type": PROBLEM_JSON },
            },
        )
    },
}
