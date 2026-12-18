import { useRef, useState } from "react";

export function AdminEmailCode({ onChange, disabled, invalid }: {
  onChange: (code: string) => void;
  disabled: boolean;
  invalid: boolean;
}) {
  const empty = () => Array<string>(6).fill("");
  const [digits, setDigits] = useState(empty);
  const refs = useRef<Array<HTMLInputElement | null>>([]);

  const put = (index: number, value: string) => {
    const clean = value.replace(/\D/g, "");
    const next = [...digits];
    if (clean.length >= 6) {
      clean.slice(0, 6).split("").forEach((digit, i) => { next[i] = digit; });
      refs.current[5]?.focus();
    } else if (clean) {
      clean.slice(0, 6 - index).split("").forEach((digit, i) => { next[index + i] = digit; });
      refs.current[Math.min(index + clean.length, 5)]?.focus();
    } else {
      next[index] = "";
    }
    setDigits(next);
    onChange(next.join(""));
  };

  return (
    <fieldset className="admin-developer-auth__code" disabled={disabled}>
      <legend>Email verification code</legend>
      <div className="admin-developer-auth__digits">
        {digits.map((digit, index) => (
          <input
            key={index}
            ref={(node) => { refs.current[index] = node; }}
            aria-label={`Email verification code, digit ${index + 1} of 6`}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? "admin-auth-error" : undefined}
            autoComplete={index === 0 ? "one-time-code" : "off"}
            inputMode="numeric"
            maxLength={6}
            autoFocus={index === 0}
            pattern="[0-9]"
            required
            value={digit}
            onChange={(event) => put(index, event.target.value)}
            onPaste={(event) => {
              const text = event.clipboardData.getData("text");
              if (!/\d/.test(text)) return;
              event.preventDefault();
              put(index, text);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowLeft" && index > 0) {
                event.preventDefault();
                refs.current[index - 1]?.focus();
              } else if (event.key === "ArrowRight" && index < 5) {
                event.preventDefault();
                refs.current[index + 1]?.focus();
              } else if (event.key === "Backspace" && !digit && index > 0) {
                event.preventDefault();
                refs.current[index - 1]?.focus();
              }
            }}
          />
        ))}
      </div>
    </fieldset>
  );
}
