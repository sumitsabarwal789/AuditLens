import { type RefObject, useState } from "react";

interface Props {
  inputRef: RefObject<HTMLInputElement | null>;
  error: string;
  isStarting: boolean;
  onStart: (url: string) => Promise<boolean>;
}

export function StartForm({ inputRef, error, isStarting, onStart }: Props) {
  const [url, setUrl] = useState("");

  return (
    <form
      noValidate
      onSubmit={async (event) => {
        event.preventDefault();
        if (await onStart(url)) setUrl("");
      }}
    >
      <label htmlFor="url">Page to audit</label>
      <div className="start-row">
        <input
          ref={inputRef}
          id="url"
          type="text"
          inputMode="url"
          autoComplete="url"
          autoCapitalize="none"
          spellCheck={false}
          autoFocus
          placeholder="https://example.com"
          aria-describedby="start-error"
          aria-invalid={error ? true : undefined}
          value={url}
          onChange={(event) => setUrl(event.target.value)}
        />
        <button type="submit" className="with-arrow" disabled={isStarting}>
          Run audit
        </button>
      </div>
      <p id="start-error" className="error" role="alert">
        {error}
      </p>
    </form>
  );
}
