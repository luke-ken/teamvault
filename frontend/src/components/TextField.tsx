import { type ComponentProps, useId } from "react"
import { Input } from "@/components/ui/input.tsx"
import { Label } from "@/components/ui/label.tsx"

type TextFieldProps = ComponentProps<typeof Input> & {
    label: string
    error?: string
}

// Label, input and message as one unit, wired for screen readers: the label names the
// input, and the message is announced as its description.
export const TextField = ({ label, error, ...input }: TextFieldProps) => {
    const id = useId()
    const errorId = `${id}-error`

    return (
        <div className="grid gap-2">
            <Label htmlFor={id}>{label}</Label>
            <Input
                id={id}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? errorId : undefined}
                {...input}
            />
            {error && (
                <p id={errorId} className="text-sm text-destructive">
                    {error}
                </p>
            )}
        </div>
    )
}
