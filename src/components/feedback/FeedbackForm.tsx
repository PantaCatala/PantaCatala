"use client";

import { useState } from "react";

const CATEGORIES = [
  { value: "bug", label: "Error / Bug" },
  { value: "feature", label: "Funcionalitat nova" },
  { value: "improvement", label: "Millora" },
  { value: "other", label: "Altres" },
] as const;

export function FeedbackForm() {
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [status, setStatus] = useState<
    "idle" | "submitting" | "success" | "error"
  >("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const [issueNumber, setIssueNumber] = useState<number | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg("");

    if (honeypot) return;

    if (description.trim().length < 20) {
      setErrorMsg("La descripció ha de tenir almenys 20 caràcters");
      return;
    }

    setStatus("submitting");

    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category, description }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Error desconegut");
      }

      setIssueNumber(data.issueNumber);
      setStatus("success");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Error desconegut");
      setStatus("error");
    }
  }

  if (status === "success") {
    return (
      <div className="text-center py-4">
        <h2 className="font-heading text-xl font-bold mb-3 text-green-600">
          Feedback enviat correctament
        </h2>
        <p className="text-foreground-muted mb-2">
          S&apos;ha creat la incidència{" "}
          <strong className="text-foreground">#{issueNumber}</strong>.
        </p>
        <p className="text-foreground-subtle text-sm">
          Revisarem el teu feedback el més aviat possible. Gràcies per ajudar a
          millorar Menjòmetre.
        </p>
        <button
          onClick={() => {
            setStatus("idle");
            setCategory("");
            setDescription("");
            setIssueNumber(null);
          }}
          className="mt-6 bg-primary hover:bg-primary-light text-white text-sm px-4 py-2 rounded-xl transition-colors"
        >
          Enviar un altre feedback
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div>
        <label
          htmlFor="category"
          className="block text-sm font-medium text-foreground-muted mb-1.5"
        >
          Categoria <span className="text-red-500">*</span>
        </label>
        <select
          id="category"
          required
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="w-full glass-input px-4 py-2 text-foreground text-sm"
        >
          <option value="" disabled>
            Selecciona una categoria
          </option>
          {CATEGORIES.map((cat) => (
            <option key={cat.value} value={cat.value}>
              {cat.label}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label
          htmlFor="description"
          className="block text-sm font-medium text-foreground-muted mb-1.5"
        >
          Descripció <span className="text-red-500">*</span>
        </label>
        <textarea
          id="description"
          required
          minLength={20}
          maxLength={5000}
          rows={6}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Descriu el problema o suggeriment amb el màxim de detall possible..."
          className="w-full glass-input px-4 py-3 text-foreground text-sm placeholder:text-foreground-subtle resize-y"
        />
        <p className="text-foreground-subtle text-xs mt-1">
          Mínim 20 caràcters ({description.length}/5000)
        </p>
      </div>

      {/* Honeypot — hidden from real users */}
      <div className="absolute -left-[9999px]" aria-hidden="true">
        <label htmlFor="website">Website</label>
        <input
          type="text"
          id="website"
          name="website"
          tabIndex={-1}
          autoComplete="off"
          value={honeypot}
          onChange={(e) => setHoneypot(e.target.value)}
        />
      </div>

      {(errorMsg || status === "error") && (
        <p className="text-red-500 text-sm">{errorMsg}</p>
      )}

      <button
        type="submit"
        disabled={status === "submitting" || !category}
        className="w-full bg-primary hover:bg-primary-light disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-medium px-4 py-2.5 rounded-xl transition-colors"
      >
        {status === "submitting" ? "Enviant..." : "Enviar feedback"}
      </button>
    </form>
  );
}
