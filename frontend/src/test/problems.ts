import { HttpResponse } from "msw"

// An error answer as the backend sends it.
export const problem = (status: number, body: Record<string, unknown> = {}) =>
    HttpResponse.json(
        { title: "Error", status, ...body },
        {
            status,
            headers: { "Content-Type": "application/problem+json" },
        },
    )

export const problemType = (name: string) =>
    `https://github.com/luke-ken/teamvault/blob/main/docs/errors.md#${name}`
