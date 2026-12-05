"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, Languages, Upload } from "lucide-react";
import { useState } from "react";
import type { Locale } from "../../i18n/translations";
import type { InsightCopy } from "../../lib/insight-posts";

const empty = { title: "", category: "", body: "" };
const languages = ["en", "es", "fr", "de", "ru", "pl"] as const;
const input = "w-full rounded-md border border-[#cfc9be] bg-white px-3 py-2 text-base outline-none focus:border-[#0f253d] focus:ring-2 focus:ring-[#0f253d]/20";
const button = "inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-4 font-semibold disabled:opacity-45";

async function prepareCover(file: File) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 20 * 1024 * 1024) {
    throw new Error("Choose a JPG, PNG or WebP image up to 20 MB.");
  }
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not prepare the cover image.");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const cover = canvas.toDataURL("image/jpeg", 0.85);
    if (cover.length > 2_000_000) throw new Error("Choose a smaller cover image.");
    return cover;
  } finally {
    bitmap.close();
  }
}

export function InsightEditor({ canTranslate, canPublish }: { canTranslate: boolean; canPublish: boolean }) {
  const [copy, setCopy] = useState<InsightCopy>(empty);
  const [cover, setCover] = useState("");
  const [versions, setVersions] = useState<Partial<Record<Locale, InsightCopy>>>({});
  const [selected, setSelected] = useState<Locale>("en");
  const [id, setId] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [published, setPublished] = useState<{ slug: string; commitUrl: string; all: boolean }>();
  const hasCopy = Object.values(copy).every((field) => field.trim());
  const allReady = languages.every((locale) =>
    Object.values(versions[locale] ?? empty).every((field) => field.trim()),
  );
  const displayed = versions[selected];

  function change(field: keyof InsightCopy, value: string) {
    setCopy((current) => ({ ...current, [field]: value }));
    setVersions({});
  }

  async function send(action: "hu" | "translate" | "all") {
    setBusy(action);
    setError("");
    const articleId = id || crypto.randomUUID();
    setId(articleId);
    try {
      const response = await fetch("/api/admin/insights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action === "translate" ? { action, copy } : { action, id: articleId, copy, cover, versions }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Request failed.");
      if (action === "translate") setVersions(result.versions);
      else setPublished({ ...result, all: action === "all" });
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : "Request failed.");
    } finally {
      setBusy("");
    }
  }

  return (
    <main className="min-h-screen bg-[#f3f0e9] text-[#172033]">
      <header className="border-b border-[#d8d2c7] bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-5 py-5">
          <h1 className="text-2xl font-semibold">New Insights article</h1>
          <Link href="/admin" className="inline-flex items-center gap-2 font-semibold text-[#0f253d]"><ArrowLeft size={16} /> Content Admin</Link>
        </div>
      </header>
      <div className="mx-auto grid max-w-5xl gap-7 px-5 py-6">
        <fieldset disabled={Boolean(busy)} className="grid min-w-0 gap-5 md:grid-cols-[minmax(0,1fr)_16rem]">
          <div className="grid gap-4">
            <label className="grid gap-1 font-semibold">Hungarian title
              <input className={input} value={copy.title} maxLength={180} onChange={(event) => change("title", event.target.value)} />
            </label>
            <label className="grid gap-1 font-semibold">Category
              <input className={input} value={copy.category} maxLength={80} onChange={(event) => change("category", event.target.value)} />
            </label>
            <label className="grid gap-1 font-semibold">Hungarian text
              <textarea className={input + " font-normal"} value={copy.body} rows={13} maxLength={14000} onChange={(event) => change("body", event.target.value)} />
            </label>
          </div>
          <div className="min-w-0 space-y-3">
            <p className="font-semibold">Shared cover image</p>
            {cover ? <Image src={cover} alt="Cover preview" width={256} height={180} unoptimized className="h-auto w-full rounded-md" /> : null}
            <label className="grid gap-2 text-sm"><span className="inline-flex items-center gap-2"><Upload size={16} /> Cover image</span>
              <input type="file" accept="image/jpeg,image/png,image/webp" className="w-full text-sm" onChange={async (event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                setError("");
                setBusy("image");
                try { setCover(await prepareCover(file)); }
                catch (issue) { setCover(""); setError(issue instanceof Error ? issue.message : "Could not read the image."); }
                finally { setBusy(""); }
              }} />
            </label>
          </div>
        </fieldset>
        <div className="flex flex-wrap gap-3 border-t border-[#d8d2c7] pt-5">
          <button className={button + " bg-[#0f253d] text-white"} disabled={!canPublish || !hasCopy || !cover || Boolean(busy)} onClick={() => void send("hu")}>Publish HU</button>
          <button className={button + " border border-[#0f253d] bg-white text-[#0f253d]"} disabled={!canTranslate || !hasCopy || Boolean(busy)} onClick={() => void send("translate")}><Languages size={17} /> Translate</button>
          <button className={button + " bg-[#805e29] text-white"} disabled={!canPublish || !allReady || !cover || Boolean(busy)} onClick={() => void send("all")}>Publish All</button>
        </div>
        {!canTranslate || !canPublish ? <p className="text-sm text-[#8f2f27]">{!canTranslate ? "Translation is not configured. " : ""}{!canPublish ? "Publishing is not configured." : ""}</p> : null}
        {busy ? <p role="status">{busy === "translate" ? "Translating..." : busy === "image" ? "Preparing cover..." : "Publishing..."}</p> : null}
        {error ? <p role="alert" className="text-[#8f2f27]">{error}</p> : null}
        {published ? <p role="status" className="text-sm">Committed {published.all ? "all seven languages" : "Hungarian"}; live after deployment. <Link className="underline" href={`/hu/insights/${published.slug}`}>Article</Link> · <a className="underline" href={published.commitUrl}>Commit</a></p> : null}
        {allReady || displayed ? (
          <fieldset disabled={Boolean(busy)} className="grid gap-4 border-t border-[#d8d2c7] pt-5">
            <legend className="text-lg font-semibold">Translations</legend>
            <label className="grid max-w-xs gap-1 font-semibold">Language
              <select className={input} value={selected} onChange={(event) => setSelected(event.target.value as Locale)}>
                {languages.map((code) => <option key={code} value={code}>{code.toUpperCase()}</option>)}
              </select>
            </label>
            {displayed ? (["title", "category", "body"] as const).map((field) => (
              <label className="grid gap-1 font-semibold capitalize" key={field}>{field}
                <textarea className={input + " font-normal"} rows={field === "body" ? 9 : 1}
                  maxLength={field === "body" ? 14000 : field === "title" ? 180 : 80}
                  value={displayed[field]}
                  onChange={(event) => setVersions((current) => ({ ...current, [selected]: { ...displayed, [field]: event.target.value } }))} />
              </label>
            )) : null}
          </fieldset>
        ) : null}
      </div>
    </main>
  );
}
