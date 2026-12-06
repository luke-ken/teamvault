// One place that turns a failed call into words. A problem without a type is one the
// user cannot fix (the generic 500, a proxy's 502): there the request id is shown, so
// a report can quote it.
import { ApiError } from "@/api/errors.ts"

export const ProblemAlert = ({ error }: { error: Error }) => {
    const problem = error instanceof ApiError ? error.problem : null

    return (
        <div
            role="alert"
            className="rounded-lg border border-destructive/50 px-3 py-2 text-sm text-destructive"
        >
            <p>
                {problem
                    ? (problem.detail ?? problem.title)
                    : "Cannot reach the server. Try again."}
            </p>
            {problem && !problem.type && problem.requestId && (
                <p className="mt-1 text-xs text-muted-foreground">
                    Request id: {problem.requestId}
                </p>
            )}
        </div>
    )
}
