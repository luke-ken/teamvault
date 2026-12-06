import type { components } from "@/api/schema"

export type ProblemDetail = components["schemas"]["ProblemDetail"]

// openapi-fetch returns an error body instead of throwing. A query only fails when
// its function throws, so the query functions wrap the body in this class.
export class ApiError extends Error {
    readonly problem: ProblemDetail

    constructor(problem: ProblemDetail) {
        super(problem.title)
        this.name = "ApiError"
        this.problem = problem
    }
}

// The name from docs/errors.md, the part of the type URI after the hash. Code switches
// on this, never on the detail text. Undefined for a problem without a type and for an
// error that is not an answer at all.
export const problemKind = (error: unknown) =>
    error instanceof ApiError ? error.problem.type?.split("#")[1] : undefined

// The field messages of a validation-failed answer, the only problem that carries any.
// Empty for everything else.
export const fieldErrors = (error: unknown) =>
    error instanceof ApiError ? (error.problem.errors ?? []) : []
