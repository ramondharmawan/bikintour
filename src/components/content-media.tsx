export function ContentMedia({ path, kind, title, youtubeId }: { path: string | null; kind: string | null; title: string; youtubeId?: string | null }) {
  if (youtubeId && /^[A-Za-z0-9_-]{11}$/.test(youtubeId)) return <iframe className="aspect-video w-full rounded-xl" src={`https://www.youtube-nocookie.com/embed/${youtubeId}`} title={title} loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
  if (!path) return null
  const url = `/api/content-media/${encodeURIComponent(path)}`
  return kind === "video" ? <video controls preload="metadata" className="aspect-video w-full rounded-xl bg-black object-contain" src={url}>Video tidak dapat diputar.</video> : <img className="aspect-video w-full rounded-xl object-cover" src={url} alt={title} />
}
